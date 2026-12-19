package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"strconv"
	"strings"

	"github.com/btcsuite/btcd/chaincfg/chainhash"
	"github.com/btcsuite/btcd/wire"
	"github.com/miekg/dns"
)

// JNetwork is the exported struct that is read from the network file
type JNetwork struct {
	Name             string
	Desc             string
	ID               string
	Port             uint16
	Pver             uint32
	GenesisHash      string
	RequiredServices uint64
	DNSName          string
	TTL              uint32
	InitialIPs       []string
	Seeders          []string
}

func loadNetwork(fName string) (*dnsseeder, error) {
	nwFile, err := os.Open(fName)
	if err != nil {
		return nil, fmt.Errorf("Error reading network file: %v", err)
	}

	defer nwFile.Close()

	var jnw JNetwork

	jsonParser := json.NewDecoder(nwFile)
	jsonParser.DisallowUnknownFields()
	if err = jsonParser.Decode(&jnw); err != nil {
		return nil, fmt.Errorf("Error decoding network file: %v", err)
	}
	var trailing interface{}
	if err = jsonParser.Decode(&trailing); err != io.EOF {
		if err == nil {
			return nil, fmt.Errorf("Error decoding network file: multiple JSON values")
		}
		return nil, fmt.Errorf("Error decoding network file: %v", err)
	}

	return initNetwork(jnw)
}

func initNetwork(jnw JNetwork) (*dnsseeder, error) {

	if jnw.Port == 0 {
		return nil, fmt.Errorf("Invalid port supplied: %v", jnw.Port)

	}

	if jnw.DNSName == "" {
		return nil, fmt.Errorf("No DNS Hostname supplied")
	}
	jnw.DNSName = strings.ToLower(strings.TrimSuffix(jnw.DNSName, "."))
	if jnw.DNSName == "" {
		return nil, fmt.Errorf("No DNS Hostname supplied")
	}
	if _, ok := dns.IsDomainName(jnw.DNSName); !ok || strings.Contains(jnw.DNSName, "*") {
		return nil, fmt.Errorf("Invalid DNS hostname supplied: %s", jnw.DNSName)
	}
	if jnw.Name == "" {
		return nil, fmt.Errorf("No network name supplied")
	}
	if jnw.Pver < wire.BIP0037Version {
		return nil, fmt.Errorf("Protocol encoding version must support BIP37 addr messages")
	}
	if len(jnw.GenesisHash) != chainhash.MaxHashStringSize {
		return nil, fmt.Errorf("Genesis hash must be exactly %d hexadecimal characters", chainhash.MaxHashStringSize)
	}
	genesisHash, err := chainhash.NewHashFromStr(jnw.GenesisHash)
	if err != nil {
		return nil, fmt.Errorf("Invalid Genesis hash: %v", err)
	}
	if jnw.RequiredServices == 0 {
		return nil, fmt.Errorf("At least one required service bit must be configured")
	}

	// init the seeder
	seeder := &dnsseeder{}
	seeder.theList = make(map[string]*node)
	seeder.port = jnw.Port
	seeder.pver = jnw.Pver
	seeder.genesisHash = genesisHash
	seeder.requiredServices = wire.ServiceFlag(jnw.RequiredServices)
	seeder.ttl = jnw.TTL
	seeder.name = jnw.Name
	seeder.desc = jnw.Desc
	seeder.dnsHost = jnw.DNSName

	// conver the network magic number to a Uint32
	t1, err := strconv.ParseUint(jnw.ID, 0, 32)
	if err != nil {
		return nil, fmt.Errorf("Error converting Network Magic number: %v", err)
	}
	seeder.id = wire.BitcoinNet(t1)

	seeder.initialIPs = jnw.InitialIPs

	// load the seeder dns
	seeder.seeders = jnw.Seeders
	for i, ip := range seeder.initialIPs {
		parsedIP := net.ParseIP(ip)
		if parsedIP == nil || !isRoutableIP(parsedIP) {
			return nil, fmt.Errorf("Invalid public bootstrap IP address: %s", ip)
		}
		seeder.initialIPs[i] = parsedIP.String()
	}
	for i, seed := range seeder.seeders {
		seed = strings.ToLower(strings.TrimSuffix(seed, "."))
		if _, ok := dns.IsDomainName(seed); !ok || strings.Contains(seed, "*") {
			return nil, fmt.Errorf("Invalid bootstrap DNS name: %s", seed)
		}
		seeder.seeders[i] = seed
	}

	// add some checks to the start & delay values to keep them sane
	seeder.maxStart = []uint32{20, 20, 20, 30}
	seeder.delay = []int64{210, 789, 234, 1876}
	seeder.maxSize = 1250

	// initialize the stats counters
	seeder.counts.NdStatus = make([]uint32, maxStatusTypes)
	seeder.counts.NdStarts = make([]uint32, maxStatusTypes)
	seeder.counts.DNSCounts = make([]uint32, maxDNSTypes)

	// some sanity checks on the loaded config options
	if seeder.ttl < 60 {
		seeder.ttl = 60
	}

	if dup, err := isDuplicateSeeder(seeder); dup == true {
		return nil, err
	}

	return seeder, nil
}

/*

 */
