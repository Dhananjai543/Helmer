package handlers

import (
	"crypto/tls"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"time"
)

func SearchNexus(w http.ResponseWriter, r *http.Request) {
	nexusBase := r.URL.Query().Get("nexusUrl")
	if nexusBase == "" {
		writeError(w, 400, "nexusUrl query parameter is required")
		return
	}

	// Build Nexus search URL with forwarded params
	searchURL, err := url.Parse(nexusBase)
	if err != nil {
		writeError(w, 400, "invalid nexusUrl: "+err.Error())
		return
	}
	searchURL.Path = "/service/rest/v1/search"

	q := url.Values{}
	forwardParams := []string{"q", "name", "version", "repository", "format", "group", "continuationToken", "sort", "direction"}
	for _, p := range forwardParams {
		if v := r.URL.Query().Get(p); v != "" {
			q.Set(p, v)
		}
	}
	searchURL.RawQuery = q.Encode()

	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	client := &http.Client{Transport: transport, Timeout: 30 * time.Second}

	resp, err := client.Get(searchURL.String())
	if err != nil {
		writeError(w, 502, "nexus request failed: "+err.Error())
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		writeError(w, resp.StatusCode, "nexus returned error: "+string(body))
		return
	}

	var nexusResp interface{}
	if err := json.NewDecoder(resp.Body).Decode(&nexusResp); err != nil {
		writeError(w, 502, "failed to parse nexus response: "+err.Error())
		return
	}

	writeSuccess(w, nexusResp)
}
