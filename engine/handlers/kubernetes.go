package handlers

import (
	"context"
	"net/http"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/tools/clientcmd"
)

func getK8sClient(kubeContext, kubeconfigPath string) (*kubernetes.Clientset, error) {
	overrides := &clientcmd.ConfigOverrides{}
	if kubeContext != "" {
		overrides.CurrentContext = kubeContext
	}

	kubeConfig := clientcmd.NewNonInteractiveDeferredLoadingClientConfig(
		getLoadingRules(kubeconfigPath),
		overrides,
	)

	restConfig, err := kubeConfig.ClientConfig()
	if err != nil {
		return nil, err
	}

	return kubernetes.NewForConfig(restConfig)
}

type namespaceInfo struct {
	Name   string            `json:"name"`
	Status string            `json:"status"`
	Labels map[string]string `json:"labels"`
}

func GetNamespaces(w http.ResponseWriter, r *http.Request) {
	kubeContext := r.URL.Query().Get("context")
	kubeconfigPath := r.URL.Query().Get("kubeconfig")

	clientset, err := getK8sClient(kubeContext, kubeconfigPath)
	if err != nil {
		writeError(w, 500, "failed to create k8s client: "+err.Error())
		return
	}

	nsList, err := clientset.CoreV1().Namespaces().List(context.Background(), metav1.ListOptions{})
	if err != nil {
		writeError(w, 500, "failed to list namespaces: "+err.Error())
		return
	}

	namespaces := make([]namespaceInfo, 0, len(nsList.Items))
	for _, ns := range nsList.Items {
		status := "Unknown"
		if ns.Status.Phase != "" {
			status = string(ns.Status.Phase)
		}
		namespaces = append(namespaces, namespaceInfo{
			Name:   ns.Name,
			Status: status,
			Labels: ns.Labels,
		})
	}

	writeSuccess(w, namespaces)
}

type configMapInfo struct {
	Name      string            `json:"name"`
	DataKeys  []string          `json:"dataKeys"`
	Data      map[string]string `json:"data"`
	CreatedAt string            `json:"createdAt,omitempty"`
}

func GetConfigMaps(w http.ResponseWriter, r *http.Request) {
	namespace := r.URL.Query().Get("namespace")
	labelSelector := r.URL.Query().Get("labelSelector")
	kubeContext := r.URL.Query().Get("context")
	kubeconfigPath := r.URL.Query().Get("kubeconfig")

	if namespace == "" {
		writeError(w, 400, "namespace query parameter is required")
		return
	}

	clientset, err := getK8sClient(kubeContext, kubeconfigPath)
	if err != nil {
		writeError(w, 500, "failed to create k8s client: "+err.Error())
		return
	}

	opts := metav1.ListOptions{}
	if labelSelector != "" {
		opts.LabelSelector = labelSelector
	}

	cmList, err := clientset.CoreV1().ConfigMaps(namespace).List(context.Background(), opts)
	if err != nil {
		writeError(w, 500, "failed to list configmaps: "+err.Error())
		return
	}

	configMaps := make([]configMapInfo, 0, len(cmList.Items))
	for _, cm := range cmList.Items {
		keys := make([]string, 0, len(cm.Data))
		for k := range cm.Data {
			keys = append(keys, k)
		}
		createdAt := ""
		if !cm.CreationTimestamp.IsZero() {
			createdAt = cm.CreationTimestamp.Format("2006-01-02T15:04:05Z")
		}
		configMaps = append(configMaps, configMapInfo{
			Name:      cm.Name,
			DataKeys:  keys,
			Data:      cm.Data,
			CreatedAt: createdAt,
		})
	}

	writeSuccess(w, configMaps)
}
