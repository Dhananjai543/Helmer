package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"helm.sh/helm/v3/pkg/action"
	"helm.sh/helm/v3/pkg/chart/loader"
	"sigs.k8s.io/yaml"
)

type upgradeRequest struct {
	Namespace        string   `json:"namespace"`
	Values           string   `json:"values"`
	AdditionalValues []string `json:"additionalValues"`
	Context          string   `json:"context"`
	Kubeconfig       string   `json:"kubeconfig"`
}

// mergeValues deep-merges multiple YAML value layers in order (later overrides earlier).
func mergeValues(base map[string]interface{}, layers []string) (map[string]interface{}, error) {
	result := base
	if result == nil {
		result = make(map[string]interface{})
	}
	for i, layer := range layers {
		if layer == "" {
			continue
		}
		var parsed map[string]interface{}
		if err := yaml.Unmarshal([]byte(layer), &parsed); err != nil {
			return nil, fmt.Errorf("invalid YAML in additional values [%d]: %w", i, err)
		}
		result = deepMerge(result, parsed)
	}
	return result, nil
}

// deepMerge recursively merges src into dst; src values override dst.
func deepMerge(dst, src map[string]interface{}) map[string]interface{} {
	for key, srcVal := range src {
		dstVal, exists := dst[key]
		if !exists {
			dst[key] = srcVal
			continue
		}
		srcMap, srcIsMap := srcVal.(map[string]interface{})
		dstMap, dstIsMap := dstVal.(map[string]interface{})
		if srcIsMap && dstIsMap {
			dst[key] = deepMerge(dstMap, srcMap)
		} else {
			dst[key] = srcVal
		}
	}
	return dst
}

func UpgradeRelease(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")

	var req upgradeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	cfg, err := getConfig(req.Namespace, req.Context, req.Kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	var vals map[string]interface{}
	if req.Values != "" {
		if err := yaml.Unmarshal([]byte(req.Values), &vals); err != nil {
			writeError(w, 400, "invalid YAML values: "+err.Error())
			return
		}
	}

	if len(req.AdditionalValues) > 0 {
		merged, err := mergeValues(vals, req.AdditionalValues)
		if err != nil {
			writeError(w, 400, err.Error())
			return
		}
		vals = merged
	}

	getClient := action.NewGet(cfg)
	rel, err := getClient.Run(name)
	if err != nil {
		writeError(w, 500, "failed to get current release: "+err.Error())
		return
	}

	client := action.NewUpgrade(cfg)
	client.Namespace = req.Namespace
	client.ReuseValues = false

	result, err := client.Run(name, rel.Chart, vals)
	if err != nil {
		writeError(w, 500, "upgrade failed: "+err.Error())
		return
	}

	updated := ""
	if !result.Info.LastDeployed.IsZero() {
		updated = result.Info.LastDeployed.Format(time.RFC3339)
	}

	writeSuccess(w, map[string]string{
		"name":     result.Name,
		"revision": fmt.Sprintf("%d", result.Version),
		"status":   string(result.Info.Status),
		"updated":  updated,
	})
}

type upgradeFromChartRequest struct {
	Namespace        string   `json:"namespace"`
	ChartID          string   `json:"chartId"`
	Values           string   `json:"values"`
	AdditionalValues []string `json:"additionalValues"`
	Context          string   `json:"context"`
	Kubeconfig       string   `json:"kubeconfig"`
}

func UpgradeReleaseFromChart(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")

	var req upgradeFromChartRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	chartDir := getChartCachePath(req.ChartID, req.Namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found in cache: "+req.ChartID)
		return
	}

	chart, err := loader.LoadDir(chartDir)
	if err != nil {
		writeError(w, 500, "failed to load chart from cache: "+err.Error())
		return
	}

	cfg, err := getConfig(req.Namespace, req.Context, req.Kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	var vals map[string]interface{}
	if req.Values != "" {
		if err := yaml.Unmarshal([]byte(req.Values), &vals); err != nil {
			writeError(w, 400, "invalid YAML values: "+err.Error())
			return
		}
	}

	if len(req.AdditionalValues) > 0 {
		merged, err := mergeValues(vals, req.AdditionalValues)
		if err != nil {
			writeError(w, 400, err.Error())
			return
		}
		vals = merged
	}

	client := action.NewUpgrade(cfg)
	client.Namespace = req.Namespace
	client.ReuseValues = false

	result, err := client.Run(name, chart, vals)
	if err != nil {
		writeError(w, 500, "upgrade from chart failed: "+err.Error())
		return
	}

	updated := ""
	if !result.Info.LastDeployed.IsZero() {
		updated = result.Info.LastDeployed.Format(time.RFC3339)
	}

	writeSuccess(w, map[string]string{
		"name":     result.Name,
		"revision": fmt.Sprintf("%d", result.Version),
		"status":   string(result.Info.Status),
		"updated":  updated,
	})
}

type installFromChartRequest struct {
	ReleaseName      string   `json:"releaseName"`
	Namespace        string   `json:"namespace"`
	ChartID          string   `json:"chartId"`
	Values           string   `json:"values"`
	AdditionalValues []string `json:"additionalValues"`
	Context          string   `json:"context"`
	Kubeconfig       string   `json:"kubeconfig"`
}

func InstallReleaseFromChart(w http.ResponseWriter, r *http.Request) {
	var req installFromChartRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	if req.ReleaseName == "" {
		writeError(w, 400, "releaseName is required")
		return
	}

	chartDir := getChartCachePath(req.ChartID, req.Namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found in cache: "+req.ChartID)
		return
	}

	chart, err := loader.LoadDir(chartDir)
	if err != nil {
		writeError(w, 500, "failed to load chart from cache: "+err.Error())
		return
	}

	cfg, err := getConfig(req.Namespace, req.Context, req.Kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	var vals map[string]interface{}
	if req.Values != "" {
		if err := yaml.Unmarshal([]byte(req.Values), &vals); err != nil {
			writeError(w, 400, "invalid YAML values: "+err.Error())
			return
		}
	}

	if len(req.AdditionalValues) > 0 {
		merged, err := mergeValues(vals, req.AdditionalValues)
		if err != nil {
			writeError(w, 400, err.Error())
			return
		}
		vals = merged
	}

	client := action.NewInstall(cfg)
	client.ReleaseName = req.ReleaseName
	client.Namespace = req.Namespace

	result, err := client.Run(chart, vals)
	if err != nil {
		writeError(w, 500, "install failed: "+err.Error())
		return
	}

	updated := ""
	if !result.Info.LastDeployed.IsZero() {
		updated = result.Info.LastDeployed.Format(time.RFC3339)
	}

	writeSuccess(w, map[string]string{
		"name":     result.Name,
		"revision": fmt.Sprintf("%d", result.Version),
		"status":   string(result.Info.Status),
		"updated":  updated,
	})
}

func ValidateYAML(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, 400, "invalid request body")
		return
	}

	var parsed interface{}
	if err := yaml.Unmarshal([]byte(body.Content), &parsed); err != nil {
		writeSuccess(w, map[string]interface{}{
			"valid": false,
			"error": err.Error(),
		})
		return
	}

	writeSuccess(w, map[string]interface{}{
		"valid": true,
		"error": nil,
	})
}
