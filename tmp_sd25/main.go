package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/QuantumNous/new-api/pkg/billingexpr"
)

func main() {
	raw, _ := os.ReadFile("/tmp/sd25_now.json")
	var exprs map[string]string
	_ = json.Unmarshal(raw, &exprs)
	cases := map[string][]map[string]any{
		"seedance-2.5":      {{"seconds": 5.0, "reference_video_seconds": 0.0, "resolution": "480p"}, {"seconds": 5.0, "reference_video_seconds": 3.0, "resolution": "720p"}, {"seconds": 30.0, "reference_video_seconds": 10.0, "resolution": "1080p"}},
		"seedance-2.0-fast": {{"seconds": 4.0, "reference_video_seconds": 0.0, "resolution": "480p"}, {"seconds": 15.0, "reference_video_seconds": 5.0, "resolution": "720p"}},
		"happywan":          {{"seconds": 5.0, "reference_video_seconds": 0.0, "resolution": "480p"}, {"seconds": 45.0, "reference_video_seconds": 10.0, "resolution": "1080p"}},
		"happywan-seconds":  {{"seconds": 10.0, "reference_video_seconds": 0.0, "resolution": "720p"}, {"seconds": 20.0, "reference_video_seconds": 5.0, "resolution": "1080p"}},
	}
	for name, expr := range exprs {
		for _, usage := range cases[name] {
			cost, _, err := billingexpr.RunExprWithRequest(expr, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: usage})
			fmt.Printf("%-20s %v -> ¥%.2f err=%v\n", name, usage, cost, err)
		}
	}
}