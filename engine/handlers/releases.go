package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"time"

	"helm.sh/helm/v3/pkg/action"
	"helm.sh/helm/v3/pkg/cli"
	"sigs.k8s.io/yaml"
)

func getConfig(namespace, context, kubeconfig string) (*action.Configuration, error) {
	settings := cli.New()
	if namespace != "" {
		settings.SetNamespace(namespace)
	}
	if context != "" {
		settings.KubeContext = context
	}
	if kubeconfig != "" {
		settings.KubeConfig = kubeconfig
	}

	cfg := new(action.Configuration)
	err := cfg.Init(settings.RESTClientGetter(), namespace, "secret", log.Printf)
	return cfg, err
}

type releaseInfo struct {
	Name         string `json:"name"`
	Namespace    string `json:"namespace"`
	Revision     string `json:"revision"`
	Updated      string `json:"updated"`
	Status       string `json:"status"`
	Chart        string `json:"chart"`
	ChartName    string `json:"chart_name"`
	ChartVersion string `json:"chart_version"`
	AppVersion   string `json:"app_version"`
}

type historyEntry struct {
	Revision    int    `json:"revision"`
	Updated     string `json:"updated"`
	Status      string `json:"status"`
	Chart       string `json:"chart"`
	AppVersion  string `json:"app_version"`
	Description string `json:"description"`
}

func ListReleases(w http.ResponseWriter, r *http.Request) {
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, "failed to init helm config: "+err.Error())
		return
	}

	client := action.NewList(cfg)
	client.All = true
	client.SetStateMask()

	results, err := client.Run()
	if err != nil {
		writeError(w, 500, "failed to list releases: "+err.Error())
		return
	}

	releases := make([]releaseInfo, 0, len(results))
	for _, rel := range results {
		updated := ""
		if !rel.Info.LastDeployed.IsZero() {
			updated = rel.Info.LastDeployed.Format(time.RFC3339)
		}
		releases = append(releases, releaseInfo{
			Name:         rel.Name,
			Namespace:    rel.Namespace,
			Revision:     fmt.Sprintf("%d", rel.Version),
			Updated:      updated,
			Status:       string(rel.Info.Status),
			Chart:        rel.Chart.Metadata.Name + "-" + rel.Chart.Metadata.Version,
			ChartName:    rel.Chart.Metadata.Name,
			ChartVersion: rel.Chart.Metadata.Version,
			AppVersion:   rel.Chart.Metadata.AppVersion,
		})
	}

	writeSuccess(w, releases)
}

func GetReleaseStatus(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewStatus(cfg)
	client.ShowDescription = true
	client.ShowResources = false

	rel, err := client.Run(name)
	if err != nil {
		writeError(w, 500, "failed to get status: "+err.Error())
		return
	}

	lastDeployed := ""
	if !rel.Info.LastDeployed.IsZero() {
		lastDeployed = rel.Info.LastDeployed.Format(time.RFC3339)
	}

	firstDeployed := ""
	if !rel.Info.FirstDeployed.IsZero() {
		firstDeployed = rel.Info.FirstDeployed.Format(time.RFC3339)
	}

	writeSuccess(w, map[string]interface{}{
		"name":           rel.Name,
		"namespace":      rel.Namespace,
		"revision":       rel.Version,
		"status":         string(rel.Info.Status),
		"chart":          rel.Chart.Metadata.Name + "-" + rel.Chart.Metadata.Version,
		"chartName":      rel.Chart.Metadata.Name,
		"chartVersion":   rel.Chart.Metadata.Version,
		"appVersion":     rel.Chart.Metadata.AppVersion,
		"lastDeployed":   lastDeployed,
		"firstDeployed":  firstDeployed,
		"description":    rel.Info.Description,
		"notes":          rel.Info.Notes,
	})
}

func GetReleaseValues(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewGetValues(cfg)
	vals, err := client.Run(name)
	if err != nil {
		writeError(w, 500, "failed to get values: "+err.Error())
		return
	}

	yamlBytes, err := yaml.Marshal(vals)
	if err != nil {
		writeError(w, 500, "failed to marshal values: "+err.Error())
		return
	}

	writeSuccess(w, string(yamlBytes))
}

func GetReleaseNotes(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewGet(cfg)
	rel, err := client.Run(name)
	if err != nil {
		writeError(w, 500, "failed to get release: "+err.Error())
		return
	}

	notes := rel.Info.Notes
	if notes == "" {
		notes = "No notes available for this release."
	}

	writeSuccess(w, notes)
}

func GetReleaseManifest(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewGet(cfg)
	rel, err := client.Run(name)
	if err != nil {
		writeError(w, 500, "failed to get manifest: "+err.Error())
		return
	}

	writeSuccess(w, rel.Manifest)
}

func UninstallRelease(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewUninstall(cfg)
	resp, err := client.Run(name)
	if err != nil {
		writeError(w, 500, "failed to uninstall release: "+err.Error())
		return
	}

	writeSuccess(w, map[string]string{
		"release": resp.Release.Name,
		"info":    resp.Info,
	})
}

func RollbackRelease(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")

	var req struct {
		Namespace  string `json:"namespace"`
		Revision   int    `json:"revision"`
		Context    string `json:"context"`
		Kubeconfig string `json:"kubeconfig"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	cfg, err := getConfig(req.Namespace, req.Context, req.Kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewRollback(cfg)
	client.Version = req.Revision

	if err := client.Run(name); err != nil {
		writeError(w, 500, "rollback failed: "+err.Error())
		return
	}

	writeSuccess(w, map[string]interface{}{
		"name":     name,
		"revision": req.Revision,
	})
}

func GetReleaseHistory(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	namespace := r.URL.Query().Get("namespace")
	context := r.URL.Query().Get("context")
	kubeconfig := r.URL.Query().Get("kubeconfig")

	cfg, err := getConfig(namespace, context, kubeconfig)
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	client := action.NewHistory(cfg)
	client.Max = 50

	history, err := client.Run(name)
	if err != nil {
		writeError(w, 500, "failed to get history: "+err.Error())
		return
	}

	entries := make([]historyEntry, 0, len(history))
	for _, rel := range history {
		updated := ""
		if !rel.Info.LastDeployed.IsZero() {
			updated = rel.Info.LastDeployed.Format(time.RFC3339)
		}
		entries = append(entries, historyEntry{
			Revision:    rel.Version,
			Updated:     updated,
			Status:      string(rel.Info.Status),
			Chart:       rel.Chart.Metadata.Name + "-" + rel.Chart.Metadata.Version,
			AppVersion:  rel.Chart.Metadata.AppVersion,
			Description: rel.Info.Description,
		})
	}

	writeSuccess(w, entries)
}
