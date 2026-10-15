package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRedactInfiniteCanvasStorageClearsSecrets(t *testing.T) {
	original := service.InfiniteCanvasStorage{
		Mode: "server_sqlite_s3",
		Providers: []service.InfiniteCanvasStorageProvider{
			{ID: "p1", Type: "s3", AccessKeyID: "key-id", SecretAccessKey: "secret-value"},
			{ID: "p2", Type: "webdav", Username: "user", Password: "pass-value"},
		},
	}

	redacted := redactInfiniteCanvasStorage(original)

	assert.Equal(t, "", redacted.Providers[0].SecretAccessKey)
	assert.Equal(t, "", redacted.Providers[1].Password)
	// 非密钥字段保留，且不得修改入参。
	assert.Equal(t, "key-id", redacted.Providers[0].AccessKeyID)
	assert.Equal(t, "secret-value", original.Providers[0].SecretAccessKey)
	assert.Equal(t, "pass-value", original.Providers[1].Password)
}

func TestValidateInfiniteCanvasStorage(t *testing.T) {
	tests := []struct {
		name      string
		storage   service.InfiniteCanvasStorage
		errorText string
	}{
		{
			name: "accepts s3 provider",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "s3", Endpoint: "https://s3.example.com", Enabled: true},
			}},
		},
		{
			name: "accepts webdav provider",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "webdav", Endpoint: "https://dav.example.com", Enabled: true},
			}},
		},
		{
			name: "rejects unknown type",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "ftp", Endpoint: "https://ftp.example.com", Enabled: true},
			}},
			errorText: "类型不支持",
		},
		{
			name: "rejects missing endpoint on an enabled provider",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "s3", Enabled: true},
			}},
			errorText: "缺少地址",
		},
		{
			name: "allows an unfinished disabled provider",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "s3", Endpoint: "https://s3.example.com", Enabled: true},
				{Type: "webdav", Enabled: false},
			}},
		},
		{
			name: "rejects mixed enabled types",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "s3", Endpoint: "https://s3.example.com", Enabled: true},
				{Type: "webdav", Endpoint: "https://dav.example.com", Enabled: true},
			}},
			errorText: "不能同时启用",
		},
		{
			name: "allows disabled provider of other type",
			storage: service.InfiniteCanvasStorage{Providers: []service.InfiniteCanvasStorageProvider{
				{Type: "s3", Endpoint: "https://s3.example.com", Enabled: true},
				{Type: "webdav", Endpoint: "https://dav.example.com", Enabled: false},
			}},
		},
		{
			name:      "rejects negative capacity limit",
			storage:   service.InfiniteCanvasStorage{CapacityLimitBytes: -1},
			errorText: "容量上限",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := validateInfiniteCanvasStorage(test.storage)
			if test.errorText == "" {
				require.NoError(t, err)
				return
			}
			require.Error(t, err)
			assert.Contains(t, err.Error(), test.errorText)
		})
	}
}

func TestValidateInfiniteCanvasStorageRejectsTooManyProviders(t *testing.T) {
	providers := make([]service.InfiniteCanvasStorageProvider, 0, infiniteCanvasMaxProviders+1)
	for i := 0; i <= infiniteCanvasMaxProviders; i++ {
		providers = append(providers, service.InfiniteCanvasStorageProvider{
			Type: "s3", Endpoint: "https://s3.example.com", Enabled: false,
		})
	}
	err := validateInfiniteCanvasStorage(service.InfiniteCanvasStorage{Providers: providers})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "最多支持")
}
