package main

import (
	"errors"
	"path/filepath"
	"testing"
)

func TestDataDirFor(t *testing.T) {
	env := map[string]string{
		"APPDATA":      filepath.Join("C:", "Users", "u", "AppData", "Roaming"),
		"LOCALAPPDATA": filepath.Join("C:", "Users", "u", "AppData", "Local"),
	}
	getenv := func(k string) string { return env[k] }
	home := func() (string, error) { return filepath.Join("home", "u"), nil }
	none := func(string) bool { return false }
	legacy := filepath.Join(env["APPDATA"], "BI3LYX")
	only := func(p string) bool { return p == legacy }

	cases := []struct {
		name, goos string
		exists     func(string) bool
		want       string
	}{
		{"windows fresh install", "windows", none, filepath.Join(env["LOCALAPPDATA"], "BI3LYX")},
		{"windows legacy install", "windows", only, legacy},
		{"linux", "linux", none, filepath.Join("home", "u", ".bi3lyx")},
		{"macos", "darwin", none, filepath.Join("home", "u", "Library", "Application Support", "BI3LYX")},
	}
	for _, c := range cases {
		got, err := dataDirFor(c.goos, getenv, home, c.exists)
		if err != nil || got != c.want {
			t.Errorf("%s: got %q, %v; want %q", c.name, got, err, c.want)
		}
	}

	if _, err := dataDirFor("windows", func(string) string { return "" }, home, none); err == nil {
		t.Error("windows without APPDATA/LOCALAPPDATA: want error")
	}
	if _, err := dataDirFor("linux", getenv, func() (string, error) { return "", errors.New("no home") }, none); err == nil {
		t.Error("linux without home: want error")
	}
}
