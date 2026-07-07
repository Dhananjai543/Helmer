package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"time"

	"helm.sh/helm/v3/pkg/action"
	"helm.sh/helm/v3/pkg/chart"
	"helm.sh/helm/v3/pkg/chart/loader"
	"sigs.k8s.io/yaml"
)

type deployFromNamespaceRequest struct {
	SourceName      string `json:"sourceName"`
	SourceNamespace string `json:"sourceNamespace"`
	TargetNamespace string `json:"targetNamespace"`
	Values          string `json:"values"`
	NexusURL        string `json:"nexusUrl"`
	Context         string `json:"context"`
	Kubeconfig      string `json:"kubeconfig"`
}

// chartHasMissingDeps returns true when the chart declares dependencies in its
// metadata but fewer sub-chart objects are actually bundled.
func chartHasMissingDeps(ch *chart.Chart) bool {
	if ch.Metadata == nil || len(ch.Metadata.Dependencies) == 0 {
		return false
	}
	return len(ch.Dependencies()) < len(ch.Metadata.Dependencies)
}

func DeployFromNamespace(w http.ResponseWriter, r *http.Request) {
	var req deployFromNamespaceRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	if req.SourceName == "" || req.SourceNamespace == "" || req.TargetNamespace == "" {
		writeError(w, 400, "sourceName, sourceNamespace, and targetNamespace are required")
		return
	}

	sourceCfg, err := getConfig(req.SourceNamespace, req.Context, req.Kubeconfig)
	if err != nil {
		writeError(w, 500, "failed to init source config: "+err.Error())
		return
	}

	getClient := action.NewGet(sourceCfg)
	sourceRelease, err := getClient.Run(req.SourceName)
	if err != nil {
		writeError(w, 500, "failed to get source release: "+err.Error())
		return
	}

	ch := sourceRelease.Chart

	// Diagnostic logging
	declaredDeps := 0
	if ch.Metadata != nil && ch.Metadata.Dependencies != nil {
		declaredDeps = len(ch.Metadata.Dependencies)
	}
	bundledDeps := len(ch.Dependencies())
	log.Printf("deploy-from-namespace: chart %s@%s — declared deps: %d, bundled deps: %d, templates: %d",
		ch.Name(), ch.Metadata.Version, declaredDeps, bundledDeps, len(ch.Templates))

	// If the release-stored chart has missing sub-charts, try to download
	// the full chart from Nexus so that all dependencies are included.
	if chartHasMissingDeps(ch) {
		log.Printf("deploy-from-namespace: chart %s has %d declared deps but only %d bundled — attempting Nexus download",
			ch.Name(), declaredDeps, bundledDeps)

		chartDir, err := DownloadAndCacheChart(ch.Name(), ch.Metadata.Version, req.NexusURL, getDeploySameAsCacheDir())
		if err != nil {
			log.Printf("deploy-from-namespace: Nexus download failed for %s@%s: %v — using release-stored chart",
				ch.Name(), ch.Metadata.Version, err)
		} else {
			enriched, err := loader.LoadDir(chartDir)
			if err != nil {
				log.Printf("deploy-from-namespace: failed to load downloaded chart from %s: %v — using release-stored chart",
					chartDir, err)
			} else {
				newBundled := len(enriched.Dependencies())
				log.Printf("deploy-from-namespace: Nexus chart loaded — bundled deps: %d (was %d), templates: %d (was %d)",
					newBundled, bundledDeps, len(enriched.Templates), len(ch.Templates))
				ch = enriched
			}
		}
	}

	var vals map[string]interface{}
	if req.Values != "" {
		if err := yaml.Unmarshal([]byte(req.Values), &vals); err != nil {
			writeError(w, 400, "invalid YAML values: "+err.Error())
			return
		}
	}

	targetCfg, err := getConfig(req.TargetNamespace, req.Context, req.Kubeconfig)
	if err != nil {
		writeError(w, 500, "failed to init target config: "+err.Error())
		return
	}

	exists := releaseExists(targetCfg, req.SourceName)

	var deployAction string
	var resultName string
	var resultRevision int
	var resultStatus string
	var resultUpdated string

	if exists {
		deployAction = "upgrade"
		client := action.NewUpgrade(targetCfg)
		client.Namespace = req.TargetNamespace
		client.ReuseValues = false

		result, err := client.Run(req.SourceName, ch, vals)
		if err != nil {
			writeError(w, 500, "upgrade failed: "+err.Error())
			return
		}
		resultName = result.Name
		resultRevision = result.Version
		resultStatus = string(result.Info.Status)
		if !result.Info.LastDeployed.IsZero() {
			resultUpdated = result.Info.LastDeployed.Format(time.RFC3339)
		}
	} else {
		deployAction = "install"
		client := action.NewInstall(targetCfg)
		client.ReleaseName = req.SourceName
		client.Namespace = req.TargetNamespace

		result, err := client.Run(ch, vals)
		if err != nil {
			writeError(w, 500, "install failed: "+err.Error())
			return
		}
		resultName = result.Name
		resultRevision = result.Version
		resultStatus = string(result.Info.Status)
		if !result.Info.LastDeployed.IsZero() {
			resultUpdated = result.Info.LastDeployed.Format(time.RFC3339)
		}
	}

	log.Printf("deploy-from-namespace: %s %s (rev %d) from %s to %s",
		deployAction, resultName, resultRevision, req.SourceNamespace, req.TargetNamespace)

	writeSuccess(w, map[string]interface{}{
		"name":     resultName,
		"action":   deployAction,
		"revision": fmt.Sprintf("%d", resultRevision),
		"status":   resultStatus,
		"updated":  resultUpdated,
	})
}

func releaseExists(cfg *action.Configuration, name string) bool {
	list := action.NewList(cfg)
	list.All = true
	list.SetStateMask()
	list.Filter = fmt.Sprintf("^%s$", name)

	results, err := list.Run()
	if err != nil {
		return false
	}
	for _, r := range results {
		if r.Name == name {
			return true
		}
	}
	return false
}
