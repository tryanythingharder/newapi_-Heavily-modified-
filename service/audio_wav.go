package service

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/tidwall/sjson"
)

var (
	l16RatePattern     = regexp.MustCompile(`rate=(\d+)`)
	l16ChannelsPattern = regexp.MustCompile(`channels=(\d+)`)
)

// WrapGeminiL16AudioAsWAV 把 Gemini TTS 返回的 audio/l16 原始 PCM 封装成 WAV。
//
// 浏览器 <audio> 无法直接播放裸 PCM，下载后也无法识别格式。上游固定返回
// audio/l16; rate=24000; channels=1，这里补一个 44 字节 WAV 头并把 mimeType
// 改成 audio/wav，其余字段（usageMetadata 等）保持原样。
func WrapGeminiL16AudioAsWAV(body []byte) []byte {
	if len(body) == 0 || !strings.Contains(string(body), "audio/l16") {
		return body
	}

	var payload struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					InlineData *struct {
						MimeType string `json:"mimeType"`
						Data     string `json:"data"`
					} `json:"inlineData"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return body
	}

	out := body
	for i, candidate := range payload.Candidates {
		for j, part := range candidate.Content.Parts {
			if part.InlineData == nil {
				continue
			}
			if !strings.HasPrefix(strings.ToLower(part.InlineData.MimeType), "audio/l16") {
				continue
			}
			pcm, err := base64.StdEncoding.DecodeString(part.InlineData.Data)
			if err != nil || len(pcm) == 0 {
				continue
			}
			rate, channels := 24000, 1
			if match := l16RatePattern.FindStringSubmatch(part.InlineData.MimeType); len(match) == 2 {
				if value, convErr := strconv.Atoi(match[1]); convErr == nil && value > 0 {
					rate = value
				}
			}
			if match := l16ChannelsPattern.FindStringSubmatch(part.InlineData.MimeType); len(match) == 2 {
				if value, convErr := strconv.Atoi(match[1]); convErr == nil && value > 0 {
					channels = value
				}
			}
			wav := pcmToWAV(pcm, rate, channels)
			path := fmt.Sprintf("candidates.%d.content.parts.%d.inlineData", i, j)
			if updated, setErr := sjson.SetBytes(out, path+".data", base64.StdEncoding.EncodeToString(wav)); setErr == nil {
				out = updated
			}
			if updated, setErr := sjson.SetBytes(out, path+".mimeType", "audio/wav"); setErr == nil {
				out = updated
			}
		}
	}
	return out
}

// pcmToWAV 给 16-bit 小端 PCM 加标准 RIFF/WAVE 头。
func pcmToWAV(pcm []byte, sampleRate, channels int) []byte {
	const bitsPerSample = 16
	blockAlign := channels * bitsPerSample / 8
	byteRate := sampleRate * blockAlign

	header := make([]byte, 44)
	copy(header[0:4], "RIFF")
	binary.LittleEndian.PutUint32(header[4:8], uint32(36+len(pcm)))
	copy(header[8:12], "WAVE")
	copy(header[12:16], "fmt ")
	binary.LittleEndian.PutUint32(header[16:20], 16)
	binary.LittleEndian.PutUint16(header[20:22], 1)
	binary.LittleEndian.PutUint16(header[22:24], uint16(channels))
	binary.LittleEndian.PutUint32(header[24:28], uint32(sampleRate))
	binary.LittleEndian.PutUint32(header[28:32], uint32(byteRate))
	binary.LittleEndian.PutUint16(header[32:34], uint16(blockAlign))
	binary.LittleEndian.PutUint16(header[34:36], bitsPerSample)
	copy(header[36:40], "data")
	binary.LittleEndian.PutUint32(header[40:44], uint32(len(pcm)))

	wav := make([]byte, 0, len(header)+len(pcm))
	wav = append(wav, header...)
	wav = append(wav, pcm...)
	return wav
}
