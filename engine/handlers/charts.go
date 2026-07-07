package handlers

import (
	"archive/tar"
	"compress/gzip"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

var knownNexusURLs = []string{
    "https://url1",
    "https://url2",
    "https://url3",
    "https://url4",
    "https://url5",
}

func getNexusCachePath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		home = os.TempDir()
	}
	return filepath.Join(home, ".helmer", "nexus-cache.json")
}

func loadNexusCache() map[string]string {
	data, err := os.ReadFile(getNexusCachePath())
	if err != nil {
		return make(map[string]string)
	}
	var cache map[string]string
	if err := json.Unmarshal(data, &cache); err != nil {
		return make(map[string]string)
	}
	return cache
}

func saveNexusCache(cache map[string]string) {
	data, err := json.MarshalIndent(cache, "", "  ")
	if err != nil {
		return
	}
	dir := filepath.Dir(getNexusCachePath())
	os.MkdirAll(dir, 0755)
	os.WriteFile(getNexusCachePath(), data, 0644)
}

func getHelmerCacheDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		home = os.TempDir()
	}
	return filepath.Join(home, ".helmer", "charts")
}

func getDeploySameAsCacheDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		home = os.TempDir()
	}
	return filepath.Join(home, ".helmer", "chartsFromOtherNamespace")
}

func getChartCachePath(chartID, namespace string) string {
	parts := strings.SplitN(chartID, "--", 2)
	if len(parts) != 2 {
		return ""
	}
	dir := filepath.Join(getHelmerCacheDir(), namespace, parts[0], parts[1])
	if _, err := os.Stat(dir); err != nil {
		return ""
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return ""
	}
	for _, e := range entries {
		if e.IsDir() {
			return filepath.Join(dir, e.Name())
		}
	}
	return dir
}

type fileEntry struct {
	Name  string      `json:"name"`
	Path  string      `json:"path"`
	IsDir bool        `json:"isDir"`
	Size  int64       `json:"size,omitempty"`
	Items []fileEntry `json:"items,omitempty"`
}

type chartDownloadRequest struct {
	URL           string `json:"url"`
	NexusURL      string `json:"nexusUrl"`
	Name          string `json:"name"`
	Version       string `json:"version"`
	Namespace     string `json:"namespace"`
	ForceDownload bool   `json:"forceDownload"`
}

type nexusSearchResponse struct {
	Items []nexusAssetItem `json:"items"`
}

type nexusAssetItem struct {
	DownloadURL string `json:"downloadUrl"`
	Path        string `json:"path"`
}

func searchSingleNexus(client *http.Client, nexusBase, name, version string) (string, error) {
	searchURL := fmt.Sprintf("%s/service/rest/v1/search/assets?name=%s&version=%s",
		strings.TrimRight(nexusBase, "/"), name, version)

	resp, err := client.Get(searchURL)
	if err != nil {
		return "", fmt.Errorf("nexus search failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return "", fmt.Errorf("nexus search returned status %d", resp.StatusCode)
	}

	var result nexusSearchResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", fmt.Errorf("failed to parse nexus response: %w", err)
	}

	for _, item := range result.Items {
		if strings.HasSuffix(item.DownloadURL, ".tgz") || strings.HasSuffix(item.DownloadURL, ".tar.gz") {
			return item.DownloadURL, nil
		}
	}

	if len(result.Items) > 0 {
		return result.Items[0].DownloadURL, nil
	}

	return "", fmt.Errorf("no assets found")
}

func resolveNexusDownloadURL(nexusBase, name, version string) (string, error) {
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	client := &http.Client{Transport: transport, Timeout: 30 * time.Second}

	cache := loadNexusCache()

	// Build ordered candidate list: cached preference -> caller-provided -> known list
	seen := make(map[string]bool)
	var candidates []string

	if preferred, ok := cache[name]; ok && preferred != "" {
		norm := strings.TrimRight(preferred, "/")
		candidates = append(candidates, norm)
		seen[norm] = true
	}

	if nexusBase != "" {
		norm := strings.TrimRight(nexusBase, "/")
		if !seen[norm] {
			candidates = append(candidates, norm)
			seen[norm] = true
		}
	}

	for _, u := range knownNexusURLs {
		norm := strings.TrimRight(u, "/")
		if !seen[norm] {
			candidates = append(candidates, norm)
			seen[norm] = true
		}
	}

	var lastErr error
	for _, nexus := range candidates {
		log.Printf("trying nexus %s for %s@%s", nexus, name, version)
		downloadURL, err := searchSingleNexus(client, nexus, name, version)
		if err == nil {
			log.Printf("found %s on %s", name, nexus)
			cache[name] = nexus
			saveNexusCache(cache)
			return downloadURL, nil
		}
		lastErr = err
	}

	if lastErr != nil {
		return "", fmt.Errorf("no assets found for %s version %s (tried %d Nexus instances)", name, version, len(candidates))
	}
	return "", fmt.Errorf("no Nexus instances available to search for %s version %s", name, version)
}

// findChartDirInCache looks for the actual chart directory inside a
// version-level cache folder (the tgz typically extracts into a subdirectory).
func findChartDirInCache(versionDir string) string {
	entries, err := os.ReadDir(versionDir)
	if err != nil {
		return ""
	}
	for _, e := range entries {
		if e.IsDir() {
			return filepath.Join(versionDir, e.Name())
		}
	}
	return versionDir
}

// DownloadAndCacheChart downloads a chart .tgz from Nexus (or uses the local
// cache if it already exists) and returns the filesystem path to the extracted
// chart directory. cacheBaseDir controls where charts are stored; pass
// getDeploySameAsCacheDir() for deploy-from-namespace or getHelmerCacheDir()
// for other flows.
func DownloadAndCacheChart(name, version, nexusURL, cacheBaseDir string) (string, error) {
	cacheDir := filepath.Join(cacheBaseDir, name, version)

	// Return cached chart if present
	if _, err := os.Stat(cacheDir); err == nil {
		chartDir := findChartDirInCache(cacheDir)
		if chartDir != "" {
			log.Printf("chart %s@%s found in cache at %s", name, version, chartDir)
			return chartDir, nil
		}
	}

	// Resolve download URL from Nexus
	downloadURL, err := resolveNexusDownloadURL(nexusURL, name, version)
	if err != nil {
		return "", fmt.Errorf("failed to resolve download URL for %s@%s: %w", name, version, err)
	}

	// Download the .tgz
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	client := &http.Client{Transport: transport, Timeout: 5 * time.Minute}

	resp, err := client.Get(downloadURL)
	if err != nil {
		return "", fmt.Errorf("failed to download chart %s@%s: %w", name, version, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return "", fmt.Errorf("download of %s@%s returned status %d", name, version, resp.StatusCode)
	}

	// Create cache directory and extract
	if err := os.MkdirAll(cacheDir, 0755); err != nil {
		return "", fmt.Errorf("failed to create cache dir: %w", err)
	}

	if err := extractTarGz(resp.Body, cacheDir); err != nil {
		os.RemoveAll(cacheDir)
		return "", fmt.Errorf("failed to extract chart %s@%s: %w", name, version, err)
	}

	chartDir := findChartDirInCache(cacheDir)
	if chartDir == "" {
		chartDir = cacheDir
	}

	log.Printf("chart %s@%s downloaded and cached at %s", name, version, chartDir)
	return chartDir, nil
}

type cachedChartInfo struct {
	ChartID    string `json:"chartId"`
	Name       string `json:"name"`
	Version    string `json:"version"`
	CachedAt   string `json:"cachedAt"`
	SizeBytes  int64  `json:"sizeBytes"`
}

func ImportLocalChart(w http.ResponseWriter, r *http.Request) {
	var req struct {
		LocalPath string `json:"localPath"`
		Name      string `json:"name"`
		Version   string `json:"version"`
		Namespace string `json:"namespace"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}
	if req.LocalPath == "" || req.Name == "" || req.Version == "" {
		writeError(w, 400, "localPath, name, and version are required")
		return
	}
	if req.Namespace == "" {
		writeError(w, 400, "namespace is required")
		return
	}

	chartID := req.Name + "--" + req.Version
	cacheDir := filepath.Join(getHelmerCacheDir(), req.Namespace, req.Name, req.Version)

	os.RemoveAll(cacheDir)
	if err := os.MkdirAll(cacheDir, 0755); err != nil {
		writeError(w, 500, "failed to create cache dir: "+err.Error())
		return
	}

	info, err := os.Stat(req.LocalPath)
	if err != nil {
		writeError(w, 400, "cannot access local path: "+err.Error())
		return
	}

	if info.IsDir() {
		if err := copyDir(req.LocalPath, cacheDir); err != nil {
			writeError(w, 500, "failed to copy chart folder: "+err.Error())
			return
		}
	} else {
		ext := strings.ToLower(filepath.Ext(req.LocalPath))
		if ext != ".tgz" && !strings.HasSuffix(strings.ToLower(req.LocalPath), ".tar.gz") {
			writeError(w, 400, "local file must be a .tgz or .tar.gz archive")
			return
		}
		f, err := os.Open(req.LocalPath)
		if err != nil {
			writeError(w, 500, "failed to open local file: "+err.Error())
			return
		}
		defer f.Close()
		if err := extractTarGz(f, cacheDir); err != nil {
			writeError(w, 500, "failed to extract archive: "+err.Error())
			return
		}
	}

	chartDir := getChartCachePath(chartID, req.Namespace)
	if chartDir == "" {
		chartDir = cacheDir
	}
	tree, err := buildFileTree(chartDir)
	if err != nil {
		writeError(w, 500, "failed to read chart files: "+err.Error())
		return
	}

	writeSuccess(w, map[string]interface{}{
		"chartId": chartID,
		"cached":  false,
		"files":   tree,
	})
}

func DownloadChart(w http.ResponseWriter, r *http.Request) {
	var req chartDownloadRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	if req.Name == "" || req.Version == "" {
		writeError(w, 400, "name and version are required")
		return
	}
	if req.Namespace == "" {
		writeError(w, 400, "namespace is required")
		return
	}

	chartID := req.Name + "--" + req.Version
	cacheDir := filepath.Join(getHelmerCacheDir(), req.Namespace, req.Name, req.Version)

	if req.ForceDownload {
		os.RemoveAll(cacheDir)
	}

	if _, err := os.Stat(cacheDir); err == nil {
		chartDir := getChartCachePath(chartID, req.Namespace)
		if chartDir == "" {
			chartDir = cacheDir
		}
		tree, err := buildFileTree(chartDir)
		if err != nil {
			writeError(w, 500, "failed to read cached chart: "+err.Error())
			return
		}
		writeSuccess(w, map[string]interface{}{
			"chartId": chartID,
			"cached":  true,
			"files":   tree,
		})
		return
	}

	downloadURL := req.URL

	// If no direct URL, try to resolve from Nexus
	if downloadURL == "" && req.NexusURL != "" {
		resolved, err := resolveNexusDownloadURL(req.NexusURL, req.Name, req.Version)
		if err != nil {
			writeError(w, 500, err.Error())
			return
		}
		downloadURL = resolved
	}

	if downloadURL == "" {
		writeError(w, 400, "chart not cached and no download URL or Nexus URL provided")
		return
	}

	// Download the .tgz
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	client := &http.Client{Transport: transport, Timeout: 5 * time.Minute}

	resp, err := client.Get(downloadURL)
	if err != nil {
		writeError(w, 500, "failed to download chart: "+err.Error())
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		writeError(w, 500, fmt.Sprintf("download returned status %d", resp.StatusCode))
		return
	}

	// Create cache directory
	if err := os.MkdirAll(cacheDir, 0755); err != nil {
		writeError(w, 500, "failed to create cache dir: "+err.Error())
		return
	}

	// Extract tar.gz
	if err := extractTarGz(resp.Body, cacheDir); err != nil {
		os.RemoveAll(cacheDir)
		writeError(w, 500, "failed to extract chart: "+err.Error())
		return
	}

	chartDir := getChartCachePath(chartID, req.Namespace)
	if chartDir == "" {
		chartDir = cacheDir
	}
	tree, err := buildFileTree(chartDir)
	if err != nil {
		writeError(w, 500, "failed to read extracted chart: "+err.Error())
		return
	}

	writeSuccess(w, map[string]interface{}{
		"chartId": chartID,
		"cached":  false,
		"files":   tree,
	})
}

func ListChartFiles(w http.ResponseWriter, r *http.Request) {
	chartID := r.PathValue("id")
	filePath := r.URL.Query().Get("path")
	namespace := r.URL.Query().Get("namespace")
	if namespace == "" {
		writeError(w, 400, "namespace query parameter is required")
		return
	}

	chartDir := getChartCachePath(chartID, namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found: "+chartID)
		return
	}

	if filePath != "" {
		// Read a specific file
		fullPath := filepath.Join(chartDir, filepath.Clean(filePath))
		if !strings.HasPrefix(fullPath, chartDir) {
			writeError(w, 400, "invalid path")
			return
		}
		content, err := os.ReadFile(fullPath)
		if err != nil {
			writeError(w, 404, "file not found: "+err.Error())
			return
		}
		writeSuccess(w, string(content))
		return
	}

	tree, err := buildFileTree(chartDir)
	if err != nil {
		writeError(w, 500, "failed to read chart files: "+err.Error())
		return
	}
	writeSuccess(w, tree)
}

func UpdateChartFile(w http.ResponseWriter, r *http.Request) {
	chartID := r.PathValue("id")
	filePath := r.URL.Query().Get("path")
	namespace := r.URL.Query().Get("namespace")

	if filePath == "" {
		writeError(w, 400, "path query parameter is required")
		return
	}
	if namespace == "" {
		writeError(w, 400, "namespace query parameter is required")
		return
	}

	chartDir := getChartCachePath(chartID, namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found: "+chartID)
		return
	}

	var body struct {
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, 400, "invalid request body")
		return
	}

	fullPath := filepath.Join(chartDir, filepath.Clean(filePath))
	if !strings.HasPrefix(fullPath, chartDir) {
		writeError(w, 400, "invalid path")
		return
	}

	if err := os.MkdirAll(filepath.Dir(fullPath), 0755); err != nil {
		writeError(w, 500, "failed to create directory: "+err.Error())
		return
	}

	if err := os.WriteFile(fullPath, []byte(body.Content), 0644); err != nil {
		writeError(w, 500, "failed to write file: "+err.Error())
		return
	}

	writeSuccess(w, nil)
}

func DeleteChartFile(w http.ResponseWriter, r *http.Request) {
	chartID := r.PathValue("id")
	filePath := r.URL.Query().Get("path")
	namespace := r.URL.Query().Get("namespace")

	if filePath == "" {
		writeError(w, 400, "path query parameter is required")
		return
	}
	if namespace == "" {
		writeError(w, 400, "namespace query parameter is required")
		return
	}

	chartDir := getChartCachePath(chartID, namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found: "+chartID)
		return
	}

	fullPath := filepath.Join(chartDir, filepath.Clean(filePath))
	if !strings.HasPrefix(fullPath, chartDir) {
		writeError(w, 400, "invalid path")
		return
	}

	info, err := os.Stat(fullPath)
	if err != nil {
		writeError(w, 404, "path not found: "+err.Error())
		return
	}

	if info.IsDir() {
		if err := os.RemoveAll(fullPath); err != nil {
			writeError(w, 500, "failed to delete folder: "+err.Error())
			return
		}
	} else {
		if err := os.Remove(fullPath); err != nil {
			writeError(w, 500, "failed to delete file: "+err.Error())
			return
		}
	}

	tree, err := buildFileTree(chartDir)
	if err != nil {
		writeError(w, 500, "failed to rebuild file tree: "+err.Error())
		return
	}
	writeSuccess(w, tree)
}

func ImportChartEntry(w http.ResponseWriter, r *http.Request) {
	chartID := r.PathValue("id")

	var req struct {
		SourcePath string `json:"sourcePath"`
		TargetDir  string `json:"targetDir"`
		IsDir      bool   `json:"isDir"`
		Namespace  string `json:"namespace"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}
	if req.Namespace == "" {
		writeError(w, 400, "namespace is required")
		return
	}

	chartDir := getChartCachePath(chartID, req.Namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found: "+chartID)
		return
	}

	targetBase := filepath.Join(chartDir, filepath.Clean(req.TargetDir))
	if !strings.HasPrefix(targetBase, chartDir) {
		writeError(w, 400, "invalid target directory")
		return
	}

	srcInfo, err := os.Stat(req.SourcePath)
	if err != nil {
		writeError(w, 400, "source path not found: "+err.Error())
		return
	}

	if req.IsDir {
		if !srcInfo.IsDir() {
			writeError(w, 400, "source is not a directory")
			return
		}
		destDir := filepath.Join(targetBase, srcInfo.Name())
		if err := copyDir(req.SourcePath, destDir); err != nil {
			writeError(w, 500, "failed to copy folder: "+err.Error())
			return
		}
	} else {
		if srcInfo.IsDir() {
			writeError(w, 400, "source is a directory, not a file")
			return
		}
		if err := os.MkdirAll(targetBase, 0755); err != nil {
			writeError(w, 500, "failed to create target directory: "+err.Error())
			return
		}
		destFile := filepath.Join(targetBase, srcInfo.Name())
		if err := copyFile(req.SourcePath, destFile); err != nil {
			writeError(w, 500, "failed to copy file: "+err.Error())
			return
		}
	}

	tree, err := buildFileTree(chartDir)
	if err != nil {
		writeError(w, 500, "failed to rebuild file tree: "+err.Error())
		return
	}
	writeSuccess(w, tree)
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	return err
}

func copyDir(src, dst string) error {
	srcInfo, err := os.Stat(src)
	if err != nil {
		return err
	}

	if err := os.MkdirAll(dst, srcInfo.Mode()); err != nil {
		return err
	}

	entries, err := os.ReadDir(src)
	if err != nil {
		return err
	}

	for _, entry := range entries {
		srcPath := filepath.Join(src, entry.Name())
		dstPath := filepath.Join(dst, entry.Name())

		if entry.IsDir() {
			if err := copyDir(srcPath, dstPath); err != nil {
				return err
			}
		} else {
			if err := copyFile(srcPath, dstPath); err != nil {
				return err
			}
		}
	}
	return nil
}

func ListCachedCharts(w http.ResponseWriter, r *http.Request) {
	namespace := r.URL.Query().Get("namespace")
	if namespace == "" {
		writeError(w, 400, "namespace query parameter is required")
		return
	}

	cacheDir := filepath.Join(getHelmerCacheDir(), namespace)
	var charts []cachedChartInfo

	nameEntries, err := os.ReadDir(cacheDir)
	if err != nil {
		writeSuccess(w, []cachedChartInfo{})
		return
	}

	for _, nameEntry := range nameEntries {
		if !nameEntry.IsDir() {
			continue
		}
		versionEntries, err := os.ReadDir(filepath.Join(cacheDir, nameEntry.Name()))
		if err != nil {
			continue
		}
		for _, versionEntry := range versionEntries {
			if !versionEntry.IsDir() {
				continue
			}
			info, _ := versionEntry.Info()
			cachedAt := ""
			var size int64
			if info != nil {
				cachedAt = info.ModTime().Format(time.RFC3339)
				size = dirSize(filepath.Join(cacheDir, nameEntry.Name(), versionEntry.Name()))
			}
			charts = append(charts, cachedChartInfo{
				ChartID:   nameEntry.Name() + "--" + versionEntry.Name(),
				Name:      nameEntry.Name(),
				Version:   versionEntry.Name(),
				CachedAt:  cachedAt,
				SizeBytes: size,
			})
		}
	}

	if charts == nil {
		charts = []cachedChartInfo{}
	}
	writeSuccess(w, charts)
}

func ClearChartCache(w http.ResponseWriter, r *http.Request) {
	chartID := r.PathValue("id")
	namespace := r.URL.Query().Get("namespace")
	if namespace == "" {
		writeError(w, 400, "namespace query parameter is required")
		return
	}

	parts := strings.SplitN(chartID, "--", 2)
	if len(parts) != 2 {
		writeError(w, 400, "invalid chart ID format")
		return
	}

	cacheDir := filepath.Join(getHelmerCacheDir(), namespace, parts[0], parts[1])
	if err := os.RemoveAll(cacheDir); err != nil {
		writeError(w, 500, "failed to clear cache: "+err.Error())
		return
	}

	writeSuccess(w, nil)
}

func ReplaceSubchart(w http.ResponseWriter, r *http.Request) {
	chartID := r.PathValue("id")

	var req struct {
		SubchartPath string `json:"subchartPath"`
		URL          string `json:"url"`
		LocalPath    string `json:"localPath"`
		Namespace    string `json:"namespace"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}

	if req.Namespace == "" {
		writeError(w, 400, "namespace is required")
		return
	}
	if req.SubchartPath == "" {
		writeError(w, 400, "subchartPath is required")
		return
	}

	chartDir := getChartCachePath(chartID, req.Namespace)
	if chartDir == "" {
		writeError(w, 404, "chart not found: "+chartID)
		return
	}

	targetDir := filepath.Join(chartDir, filepath.Clean(req.SubchartPath))
	if !strings.HasPrefix(targetDir, chartDir) {
		writeError(w, 400, "invalid subchart path")
		return
	}

	if req.URL != "" {
		transport := &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		}
		client := &http.Client{Transport: transport, Timeout: 5 * time.Minute}

		resp, err := client.Get(req.URL)
		if err != nil {
			writeError(w, 500, "failed to download subchart: "+err.Error())
			return
		}
		defer resp.Body.Close()

		if resp.StatusCode != 200 {
			writeError(w, 500, fmt.Sprintf("download returned status %d", resp.StatusCode))
			return
		}

		if err := os.RemoveAll(targetDir); err != nil {
			writeError(w, 500, "failed to remove old subchart: "+err.Error())
			return
		}

		parentDir := filepath.Dir(targetDir)
		if err := os.MkdirAll(parentDir, 0755); err != nil {
			writeError(w, 500, "failed to create parent directory: "+err.Error())
			return
		}

		// Extract .tgz into a temp directory first, then move the extracted content
		tmpDir, err := os.MkdirTemp("", "helmer-subchart-*")
		if err != nil {
			writeError(w, 500, "failed to create temp dir: "+err.Error())
			return
		}
		defer os.RemoveAll(tmpDir)

		if err := extractTarGz(resp.Body, tmpDir); err != nil {
			writeError(w, 500, "failed to extract subchart: "+err.Error())
			return
		}

		// The .tgz usually extracts to a single subdirectory; use that as the subchart
		entries, err := os.ReadDir(tmpDir)
		if err != nil {
			writeError(w, 500, "failed to read extracted files: "+err.Error())
			return
		}

		srcDir := tmpDir
		for _, e := range entries {
			if e.IsDir() {
				srcDir = filepath.Join(tmpDir, e.Name())
				break
			}
		}

		if err := copyDir(srcDir, targetDir); err != nil {
			writeError(w, 500, "failed to copy subchart: "+err.Error())
			return
		}
	} else if req.LocalPath != "" {
		srcInfo, err := os.Stat(req.LocalPath)
		if err != nil {
			writeError(w, 400, "local path not found: "+err.Error())
			return
		}

		if !srcInfo.IsDir() {
			// It's a .tgz file — extract it
			f, err := os.Open(req.LocalPath)
			if err != nil {
				writeError(w, 500, "failed to open local file: "+err.Error())
				return
			}
			defer f.Close()

			if err := os.RemoveAll(targetDir); err != nil {
				writeError(w, 500, "failed to remove old subchart: "+err.Error())
				return
			}

			tmpDir, err := os.MkdirTemp("", "helmer-subchart-*")
			if err != nil {
				writeError(w, 500, "failed to create temp dir: "+err.Error())
				return
			}
			defer os.RemoveAll(tmpDir)

			if err := extractTarGz(f, tmpDir); err != nil {
				writeError(w, 500, "failed to extract subchart: "+err.Error())
				return
			}

			entries, err := os.ReadDir(tmpDir)
			if err != nil {
				writeError(w, 500, "failed to read extracted files: "+err.Error())
				return
			}

			srcDir := tmpDir
			for _, e := range entries {
				if e.IsDir() {
					srcDir = filepath.Join(tmpDir, e.Name())
					break
				}
			}

			if err := copyDir(srcDir, targetDir); err != nil {
				writeError(w, 500, "failed to copy subchart: "+err.Error())
				return
			}
		} else {
			if err := os.RemoveAll(targetDir); err != nil {
				writeError(w, 500, "failed to remove old subchart: "+err.Error())
				return
			}
			if err := copyDir(req.LocalPath, targetDir); err != nil {
				writeError(w, 500, "failed to copy subchart: "+err.Error())
				return
			}
		}
	} else {
		writeError(w, 400, "either url or localPath is required")
		return
	}

	tree, err := buildFileTree(chartDir)
	if err != nil {
		writeError(w, 500, "failed to rebuild file tree: "+err.Error())
		return
	}
	writeSuccess(w, tree)
}

func extractTarGz(r io.Reader, dest string) error {
	gzr, err := gzip.NewReader(r)
	if err != nil {
		return fmt.Errorf("gzip reader: %w", err)
	}
	defer gzr.Close()

	tr := tar.NewReader(gzr)
	for {
		header, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return fmt.Errorf("tar reader: %w", err)
		}

		target := filepath.Join(dest, filepath.Clean(header.Name))
		if !strings.HasPrefix(target, dest) {
			continue
		}

		switch header.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0755); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
				return err
			}
			f, err := os.Create(target)
			if err != nil {
				return err
			}
			if _, err := io.Copy(f, io.LimitReader(tr, 50*1024*1024)); err != nil {
				f.Close()
				return err
			}
			f.Close()
		}
	}
	return nil
}

func buildFileTree(root string) ([]fileEntry, error) {
	var entries []fileEntry

	items, err := os.ReadDir(root)
	if err != nil {
		return nil, err
	}

	for _, item := range items {
		entry := fileEntry{
			Name:  item.Name(),
			Path:  item.Name(),
			IsDir: item.IsDir(),
		}
		if item.IsDir() {
			sub, err := buildFileTreeRecursive(filepath.Join(root, item.Name()), item.Name())
			if err != nil {
				return nil, err
			}
			entry.Items = sub
		} else {
			info, _ := item.Info()
			if info != nil {
				entry.Size = info.Size()
			}
		}
		entries = append(entries, entry)
	}

	return entries, nil
}

func buildFileTreeRecursive(dir, prefix string) ([]fileEntry, error) {
	var entries []fileEntry

	items, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}

	for _, item := range items {
		relPath := prefix + "/" + item.Name()
		entry := fileEntry{
			Name:  item.Name(),
			Path:  relPath,
			IsDir: item.IsDir(),
		}
		if item.IsDir() {
			sub, err := buildFileTreeRecursive(filepath.Join(dir, item.Name()), relPath)
			if err != nil {
				return nil, err
			}
			entry.Items = sub
		} else {
			info, _ := item.Info()
			if info != nil {
				entry.Size = info.Size()
			}
		}
		entries = append(entries, entry)
	}

	return entries, nil
}

func dirSize(path string) int64 {
	var size int64
	filepath.Walk(path, func(_ string, info os.FileInfo, _ error) error {
		if info != nil && !info.IsDir() {
			size += info.Size()
		}
		return nil
	})
	return size
}

func getHelmerBaseDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		home = os.TempDir()
	}
	return filepath.Join(home, ".helmer")
}

func GetCacheSize(w http.ResponseWriter, r *http.Request) {
	baseDir := getHelmerBaseDir()
	size := dirSize(baseDir)
	writeSuccess(w, map[string]int64{"sizeBytes": size})
}

func PurgeChartCache(w http.ResponseWriter, r *http.Request) {
	var req struct {
		CutoffDate string `json:"cutoffDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "invalid request body: "+err.Error())
		return
	}
	if req.CutoffDate == "" {
		writeError(w, 400, "cutoffDate is required")
		return
	}

	cutoff, err := time.Parse(time.RFC3339, req.CutoffDate)
	if err != nil {
		writeError(w, 400, "invalid cutoffDate format (expected RFC3339): "+err.Error())
		return
	}

	var deletedCount int
	var freedBytes int64

	purgeDir := func(baseDir string) {
		nameEntries, err := os.ReadDir(baseDir)
		if err != nil {
			return
		}
		for _, nameEntry := range nameEntries {
			if !nameEntry.IsDir() {
				continue
			}
			namePath := filepath.Join(baseDir, nameEntry.Name())
			versionEntries, err := os.ReadDir(namePath)
			if err != nil {
				continue
			}
			for _, versionEntry := range versionEntries {
				if !versionEntry.IsDir() {
					continue
				}
				versionPath := filepath.Join(namePath, versionEntry.Name())
				info, err := versionEntry.Info()
				if err != nil {
					continue
				}
				if info.ModTime().Before(cutoff) {
					size := dirSize(versionPath)
					if err := os.RemoveAll(versionPath); err == nil {
						deletedCount++
						freedBytes += size
					}
				}
			}
			// Clean up empty name directory
			remaining, _ := os.ReadDir(namePath)
			if len(remaining) == 0 {
				os.Remove(namePath)
			}
		}
	}

	// Purge ~/.helmer/charts/{namespace}/{name}/{version}
	chartsBase := getHelmerCacheDir()
	nsEntries, err := os.ReadDir(chartsBase)
	if err == nil {
		for _, nsEntry := range nsEntries {
			if !nsEntry.IsDir() {
				continue
			}
			nsPath := filepath.Join(chartsBase, nsEntry.Name())
			purgeDir(nsPath)
			// Clean up empty namespace directory
			remaining, _ := os.ReadDir(nsPath)
			if len(remaining) == 0 {
				os.Remove(nsPath)
			}
		}
	}

	// Purge ~/.helmer/chartsFromOtherNamespace/{name}/{version}
	deploySameAsBase := getDeploySameAsCacheDir()
	purgeDir(deploySameAsBase)

	log.Printf("purge complete: deleted %d charts, freed %d bytes", deletedCount, freedBytes)
	writeSuccess(w, map[string]interface{}{
		"deletedCount": deletedCount,
		"freedBytes":   freedBytes,
	})
}
