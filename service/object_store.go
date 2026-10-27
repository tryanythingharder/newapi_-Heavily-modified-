package service

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// 对象存储（Cloudflare R2，S3 兼容）写入。
// 只实现 PutObject，用标准库手写 AWS SigV4，避免为了一次上传引入整套 S3 SDK。

type objectStoreConfig struct {
	Endpoint   string
	Bucket     string
	Region     string
	AccessKey  string
	SecretKey  string
	PublicBase string
	Prefix     string
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func loadObjectStoreConfig() (*objectStoreConfig, error) {
	cfg := &objectStoreConfig{
		Endpoint:   strings.TrimRight(strings.TrimSpace(os.Getenv("R2_ENDPOINT")), "/"),
		Bucket:     strings.TrimSpace(os.Getenv("R2_BUCKET")),
		Region:     envOr("R2_REGION", "auto"),
		AccessKey:  strings.TrimSpace(os.Getenv("R2_ACCESS_KEY")),
		SecretKey:  strings.TrimSpace(os.Getenv("R2_SECRET_KEY")),
		PublicBase: strings.TrimRight(strings.TrimSpace(os.Getenv("R2_PUBLIC_BASE")), "/"),
		Prefix:     strings.Trim(strings.TrimSpace(os.Getenv("R2_PREFIX")), "/"),
	}
	if cfg.Endpoint == "" || cfg.Bucket == "" || cfg.AccessKey == "" ||
		cfg.SecretKey == "" || cfg.PublicBase == "" {
		return nil, errors.New("object store is not configured")
	}
	if cfg.Prefix == "" {
		cfg.Prefix = "relay"
	}
	return cfg, nil
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(data))
	return mac.Sum(nil)
}

// putObject 用 SigV4 签名上传一个对象。
func (cfg *objectStoreConfig) putObject(ctx context.Context, key string, body []byte, contentType string) error {
	endpoint, err := url.Parse(cfg.Endpoint)
	if err != nil {
		return fmt.Errorf("parse endpoint: %w", err)
	}
	canonicalURI := "/" + cfg.Bucket + "/" + key
	payloadHash := sha256Hex(body)

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")

	canonicalHeaders := "host:" + endpoint.Host + "\n" +
		"x-amz-content-sha256:" + payloadHash + "\n" +
		"x-amz-date:" + amzDate + "\n"
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	canonicalRequest := "PUT\n" + canonicalURI + "\n\n" + canonicalHeaders + "\n" +
		signedHeaders + "\n" + payloadHash

	scope := dateStamp + "/" + cfg.Region + "/s3/aws4_request"
	stringToSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" +
		sha256Hex([]byte(canonicalRequest))

	signingKey := hmacSHA256([]byte("AWS4"+cfg.SecretKey), dateStamp)
	signingKey = hmacSHA256(signingKey, cfg.Region)
	signingKey = hmacSHA256(signingKey, "s3")
	signingKey = hmacSHA256(signingKey, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(signingKey, stringToSign))

	authorization := "AWS4-HMAC-SHA256 Credential=" + cfg.AccessKey + "/" + scope +
		", SignedHeaders=" + signedHeaders + ", Signature=" + signature

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, cfg.Endpoint+canonicalURI, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("x-amz-content-sha256", payloadHash)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", authorization)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}

	client := &http.Client{Timeout: 60 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("put object: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		preview, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("put object status %d: %s", resp.StatusCode, string(preview))
	}
	return nil
}
