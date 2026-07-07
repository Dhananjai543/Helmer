package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"helmer-engine/handlers"
)

func main() {
	port := flag.Int("port", 19850, "HTTP server port")
	flag.Parse()

	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"ok": true})
	})

	mux.HandleFunc("GET /api/contexts", handlers.GetContexts)
	mux.HandleFunc("POST /api/contexts/current", handlers.SetContext)
	mux.HandleFunc("POST /api/connection-test", handlers.TestConnection)

	mux.HandleFunc("GET /api/namespaces", handlers.GetNamespaces)
	mux.HandleFunc("GET /api/configmaps", handlers.GetConfigMaps)

	mux.HandleFunc("GET /api/releases", handlers.ListReleases)
	mux.HandleFunc("DELETE /api/releases/{name}", handlers.UninstallRelease)
	mux.HandleFunc("GET /api/releases/{name}/status", handlers.GetReleaseStatus)
	mux.HandleFunc("GET /api/releases/{name}/values", handlers.GetReleaseValues)
	mux.HandleFunc("GET /api/releases/{name}/notes", handlers.GetReleaseNotes)
	mux.HandleFunc("GET /api/releases/{name}/manifest", handlers.GetReleaseManifest)
	mux.HandleFunc("GET /api/releases/{name}/history", handlers.GetReleaseHistory)
	mux.HandleFunc("POST /api/releases/{name}/rollback", handlers.RollbackRelease)
	mux.HandleFunc("POST /api/releases/{name}/upgrade", handlers.UpgradeRelease)
	mux.HandleFunc("POST /api/releases/{name}/upgrade-from-chart", handlers.UpgradeReleaseFromChart)

	mux.HandleFunc("POST /api/releases/deploy-from-namespace", handlers.DeployFromNamespace)
	mux.HandleFunc("POST /api/releases/install-from-chart", handlers.InstallReleaseFromChart)

	mux.HandleFunc("POST /api/yaml/validate", handlers.ValidateYAML)

	mux.HandleFunc("POST /api/charts/import-local", handlers.ImportLocalChart)
	mux.HandleFunc("POST /api/charts/download", handlers.DownloadChart)
	mux.HandleFunc("GET /api/charts/cache", handlers.ListCachedCharts)
	mux.HandleFunc("GET /api/charts/{id}/files", handlers.ListChartFiles)
	mux.HandleFunc("PUT /api/charts/{id}/files", handlers.UpdateChartFile)
	mux.HandleFunc("DELETE /api/charts/{id}/files", handlers.DeleteChartFile)
	mux.HandleFunc("POST /api/charts/{id}/import", handlers.ImportChartEntry)
	mux.HandleFunc("POST /api/charts/{id}/replace-subchart", handlers.ReplaceSubchart)
	mux.HandleFunc("DELETE /api/charts/{id}/cache", handlers.ClearChartCache)

	mux.HandleFunc("POST /api/charts/purge", handlers.PurgeChartCache)
	mux.HandleFunc("GET /api/cache/size", handlers.GetCacheSize)

	mux.HandleFunc("GET /api/nexus/search", handlers.SearchNexus)

	addr := fmt.Sprintf("127.0.0.1:%d", *port)

	go func() {
		sigCh := make(chan os.Signal, 1)
		signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
		<-sigCh
		log.Println("shutting down")
		os.Exit(0)
	}()

	log.Printf("helmer-engine listening on %s", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
