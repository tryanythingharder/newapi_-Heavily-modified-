package controller

import (
	"net/url"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestIsPresignedTaskMediaURL pins the redirect policy for object-storage
// links: only URLs that authorize themselves through the query string may be
// followed across origins after the channel credential is stripped.
func TestIsPresignedTaskMediaURL(t *testing.T) {
	parse := func(raw string) *url.URL {
		parsed, err := url.Parse(raw)
		require.NoError(t, err)
		return parsed
	}

	assert.False(t, isPresignedTaskMediaURL(nil))

	cases := []struct {
		name string
		url  string
		want bool
	}{
		{"oss signature", "https://infinite-oss.online/objects/new-api/videos/task_x?download=0&expires=1&signature=abc", true},
		{"s3 signature", "https://bucket.s3.amazonaws.com/key?X-Amz-Signature=abc&X-Amz-Credential=def", true},
		{"gcs signature", "https://storage.googleapis.com/key?X-Goog-Signature=abc", true},
		{"short sig", "https://cdn.example/v.mp4?sig=abc", true},
		{"plain object url", "https://cdn.example/v.mp4", false},
		{"unrelated query", "https://cdn.example/v.mp4?download=1", false},
		{"empty signature", "https://cdn.example/v.mp4?signature=", false},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			assert.Equal(t, testCase.want, isPresignedTaskMediaURL(parse(testCase.url)))
		})
	}
}
