package main

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
)

// defaultDataDir returns the data directory BI3LYX Core uses by default on
// this system, so that the miner finds Core's .cookie without --datadir.
//
//	Windows: %APPDATA%\BI3LYX if it exists (older installs),
//	         otherwise %LOCALAPPDATA%\BI3LYX
//	macOS:   ~/Library/Application Support/BI3LYX
//	Others:  ~/.bi3lyx
func defaultDataDir() (string, error) {
	return dataDirFor(runtime.GOOS, os.Getenv, os.UserHomeDir, dirExists)
}

func dataDirFor(goos string, getenv func(string) string, home func() (string, error), exists func(string) bool) (string, error) {
	switch goos {
	case "windows":
		if appData := getenv("APPDATA"); appData != "" {
			legacy := filepath.Join(appData, "BI3LYX")
			if exists(legacy) {
				return legacy, nil
			}
		}
		if local := getenv("LOCALAPPDATA"); local != "" {
			return filepath.Join(local, "BI3LYX"), nil
		}
		if appData := getenv("APPDATA"); appData != "" {
			return filepath.Join(appData, "BI3LYX"), nil
		}
		return "", errors.New("cannot find %LOCALAPPDATA% or %APPDATA%; set --datadir")
	case "darwin":
		h, err := home()
		if err != nil {
			return "", err
		}
		return filepath.Join(h, "Library", "Application Support", "BI3LYX"), nil
	default:
		h, err := home()
		if err != nil {
			return "", err
		}
		return filepath.Join(h, ".bi3lyx"), nil
	}
}

func dirExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}
