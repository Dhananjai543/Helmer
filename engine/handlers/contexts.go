package handlers

import (
	"encoding/json"
	"net/http"

	"k8s.io/client-go/discovery"
	"k8s.io/client-go/tools/clientcmd"
)

type kubeContext struct {
	Name      string `json:"name"`
	Cluster   string `json:"cluster"`
	Namespace string `json:"namespace"`
	User      string `json:"user"`
	Server    string `json:"server"`
	IsCurrent bool   `json:"isCurrent"`
}

func getLoadingRules(kubeconfigPath string) *clientcmd.ClientConfigLoadingRules {
	rules := clientcmd.NewDefaultClientConfigLoadingRules()
	if kubeconfigPath != "" {
		rules.ExplicitPath = kubeconfigPath
	}
	return rules
}

func GetContexts(w http.ResponseWriter, r *http.Request) {
	kubeconfigPath := r.URL.Query().Get("kubeconfig")
	rules := getLoadingRules(kubeconfigPath)
	config, err := rules.Load()
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	var contexts []kubeContext
	for name, ctx := range config.Contexts {
		server := "unknown"
		if cluster, ok := config.Clusters[ctx.Cluster]; ok {
			server = cluster.Server
		}
		ns := ctx.Namespace
		if ns == "" {
			ns = "default"
		}
		contexts = append(contexts, kubeContext{
			Name:      name,
			Cluster:   ctx.Cluster,
			Namespace: ns,
			User:      ctx.AuthInfo,
			Server:    server,
			IsCurrent: name == config.CurrentContext,
		})
	}

	writeSuccess(w, contexts)
}

func SetContext(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Context    string `json:"context"`
		Kubeconfig string `json:"kubeconfig"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, 400, "invalid request body")
		return
	}

	rules := getLoadingRules(body.Kubeconfig)
	config, err := rules.Load()
	if err != nil {
		writeError(w, 500, err.Error())
		return
	}

	if _, ok := config.Contexts[body.Context]; !ok {
		writeError(w, 404, "context not found: "+body.Context)
		return
	}

	config.CurrentContext = body.Context
	writeTarget := rules.GetDefaultFilename()
	if body.Kubeconfig != "" {
		writeTarget = body.Kubeconfig
	}
	if err := clientcmd.WriteToFile(*config, writeTarget); err != nil {
		writeError(w, 500, "failed to write kubeconfig: "+err.Error())
		return
	}

	writeSuccess(w, nil)
}

func TestConnection(w http.ResponseWriter, r *http.Request) {
	contextName := r.URL.Query().Get("context")
	kubeconfigPath := r.URL.Query().Get("kubeconfig")

	overrides := &clientcmd.ConfigOverrides{}
	if contextName != "" {
		overrides.CurrentContext = contextName
	}

	kubeConfig := clientcmd.NewNonInteractiveDeferredLoadingClientConfig(
		getLoadingRules(kubeconfigPath),
		overrides,
	)

	restConfig, err := kubeConfig.ClientConfig()
	if err != nil {
		writeError(w, 500, "failed to build client config: "+err.Error())
		return
	}
	restConfig.Timeout = 15_000_000_000 // 15 seconds

	disc, err := discovery.NewDiscoveryClientForConfig(restConfig)
	if err != nil {
		writeError(w, 500, "failed to create discovery client: "+err.Error())
		return
	}

	info, err := disc.ServerVersion()
	if err != nil {
		writeError(w, 500, "connection failed: "+err.Error())
		return
	}

	writeSuccess(w, map[string]string{
		"gitVersion": info.GitVersion,
		"platform":   info.Platform,
		"goVersion":  info.GoVersion,
	})
}
