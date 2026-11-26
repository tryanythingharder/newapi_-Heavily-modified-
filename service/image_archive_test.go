package service

import (
	"context"
	"strings"
	"testing"
)

func TestArchiveImageURLsFallsBackToSignedProxy(t *testing.T) {
	// 未配置对象存储时也必须替换掉上游直链
	t.Setenv("R2_ENDPOINT", "")
	t.Setenv("R2_BUCKET", "")
	t.Setenv("R2_ACCESS_KEY", "")
	t.Setenv("R2_SECRET_KEY", "")
	t.Setenv("R2_PUBLIC_BASE", "")
	t.Setenv("IMAGE_PROXY_BASE", "https://relaycat.best")

	body := []byte(`{"data":[{"url":"https://upstream-vendor.example/img/a.png"}],"note":"![x](https://upstream-vendor.example/b.png)"}`)
	out := string(ArchiveImageURLs(context.Background(), body, true))

	if strings.Contains(out, "upstream-vendor.example") {
		t.Fatalf("上游域名仍然出现在响应体: %s", out)
	}
	if !strings.Contains(out, "/v1/images/proxy/") {
		t.Fatalf("未生成签名代理地址: %s", out)
	}
}

func TestArchiveImageURLsKeepsOwnHosts(t *testing.T) {
	t.Setenv("R2_ENDPOINT", "")
	t.Setenv("R2_PUBLIC_BASE", "https://cdn.relaycat.best")
	body := []byte(`{"data":[{"url":"https://cdn.relaycat.best/relay/a.png"}]}`)
	out := string(ArchiveImageURLs(context.Background(), body, true))
	if !strings.Contains(out, "https://cdn.relaycat.best/relay/a.png") {
		t.Fatalf("自有域名不应被改写: %s", out)
	}
}

func TestArchiveConservativeKeepsProseURLs(t *testing.T) {
	t.Setenv("R2_ENDPOINT", "")
	t.Setenv("R2_PUBLIC_BASE", "")
	body := []byte(`{"choices":[{"message":{"content":"参考 https://docs.example.com/guide 这个链接"}}]}`)
	out := string(ArchiveImageURLs(context.Background(), body, false))
	if !strings.Contains(out, "https://docs.example.com/guide") {
		t.Fatalf("聊天正文里的普通链接不应被改写: %s", out)
	}
}

func TestArchiveAggressiveRewritesBareURLs(t *testing.T) {
	t.Setenv("R2_ENDPOINT", "")
	t.Setenv("R2_PUBLIC_BASE", "")
	t.Setenv("IMAGE_PROXY_BASE", "https://relaycat.best")
	body := []byte(`{"output":["https://upstream.example/a.png"]}`)
	out := string(ArchiveImageURLs(context.Background(), body, true))
	if strings.Contains(out, "upstream.example") {
		t.Fatalf("激进模式应改写裸链接: %s", out)
	}
	if !strings.Contains(out, "/v1/images/proxy/") {
		t.Fatalf("未生成代理地址: %s", out)
	}
}
