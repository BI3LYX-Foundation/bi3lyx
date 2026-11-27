package main

import (
	"bytes"
	"errors"
	"net"
	"strconv"
	"testing"
	"time"

	"github.com/btcsuite/btcd/wire"
	"github.com/miekg/dns"
)

const (
	bi3lyxMagic       wire.BitcoinNet = 0xa75913b3
	bi3lyxGenesisHash                 = "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8"
)

func TestBI3LYXNetworkConfigAndWireMagic(t *testing.T) {
	seeder, err := loadNetwork("configs/bi3lyx-mainnet.json")
	if err != nil {
		t.Fatal(err)
	}
	if seeder.id != bi3lyxMagic {
		t.Fatalf("network magic = %#x, want %#x", seeder.id, bi3lyxMagic)
	}
	if seeder.port != 19333 {
		t.Fatalf("P2P port = %d, want 19333", seeder.port)
	}
	if seeder.genesisHash.String() != bi3lyxGenesisHash {
		t.Fatalf("Genesis hash = %s, want %s", seeder.genesisHash, bi3lyxGenesisHash)
	}
	if seeder.requiredServices != wire.ServiceFlag(9) {
		t.Fatalf("required service flags = %#x, want 0x9", seeder.requiredServices)
	}
	if len(seeder.initialIPs) != 0 || len(seeder.seeders) != 0 {
		t.Fatal("example configuration must not contain invented bootstrap peers")
	}

	var message bytes.Buffer
	if err := wire.WriteMessage(&message, wire.NewMsgVerAck(), seeder.pver, seeder.id); err != nil {
		t.Fatal(err)
	}
	wantMagic := []byte{0xb3, 0x13, 0x59, 0xa7}
	if !bytes.Equal(message.Bytes()[:4], wantMagic) {
		t.Fatalf("serialized magic = %x, want %x", message.Bytes()[:4], wantMagic)
	}
}

func TestDNSServiceQueryNames(t *testing.T) {
	tests := []struct {
		name string
		want bool
	}{
		{"seed.bi3lyx.com.", true},
		{"x9.seed.bi3lyx.com.", true},
		{"X9.SEED.BI3LYX.COM.", true},
		{"x1.seed.bi3lyx.com.", false},
		{"x19.seed.bi3lyx.com.", false},
		{"xzz.seed.bi3lyx.com.", false},
		{"notx9.seed.bi3lyx.com.", false},
		{"x9.other.example.", false},
		{"x9.seed.bi3lyx.com.example.", false},
	}
	for _, test := range tests {
		if got := isSupportedServiceQuery(test.name, "seed.bi3lyx.com", wire.ServiceFlag(9)); got != test.want {
			t.Errorf("isSupportedServiceQuery(%q) = %t, want %t", test.name, got, test.want)
		}
	}
}

func TestDNSRecordsOnlyIncludeBI3LYXServicePeersOnDefaultPort(t *testing.T) {
	oldDNS := config.dns
	oldStats := config.stats
	oldSeeders := config.seeders
	config.dns = make(map[string][]dns.RR)
	config.stats = false
	defer func() {
		config.dns = oldDNS
		config.stats = oldStats
		config.seeders = oldSeeders
	}()

	seeder := &dnsseeder{
		name:             "BI3LYX Mainnet",
		dnsHost:          "seed.bi3lyx.com",
		port:             19333,
		requiredServices: wire.ServiceFlag(9),
		ttl:              300,
		theList:          make(map[string]*node),
	}
	for _, peer := range []struct {
		ip       string
		port     uint16
		services wire.ServiceFlag
	}{
		{"8.8.8.8", 19333, wire.ServiceFlag(9)},
		{"8.8.4.4", 19333, wire.ServiceFlag(1)},
		{"1.1.1.1", 19334, wire.ServiceFlag(9)},
	} {
		tcpAddr := &net.TCPAddr{IP: net.ParseIP(peer.ip), Port: int(peer.port)}
		address, err := wire.NewNetAddress(tcpAddr, peer.services)
		if err != nil {
			t.Fatal(err)
		}
		key := net.JoinHostPort(peer.ip, strconv.Itoa(int(peer.port)))
		seeder.theList[key] = &node{na: address, services: peer.services, status: statusCG, dnsType: dnsV4Std}
	}

	updateDNS(seeder)
	records := config.dns["seed.bi3lyx.com.A"]
	if len(records) != 1 {
		t.Fatalf("A records = %d, want only the single eligible peer", len(records))
	}
	if got := records[0].(*dns.A).A.String(); got != "8.8.8.8" {
		t.Fatalf("A record = %s, want 8.8.8.8", got)
	}
	config.seeders = map[string]*dnsseeder{"BI3LYX Mainnet": seeder}
	answers := dnsAnswers("x9.seed.bi3lyx.com.", "A")
	if len(answers) != 1 || answers[0].Header().Name != "x9.seed.bi3lyx.com." {
		t.Fatalf("service-bit DNS response = %v, want one answer owned by the queried name", answers)
	}
}

func TestDNSResponsesOverUDPAndTCP(t *testing.T) {
	oldDNS := config.dns
	oldStats := config.stats
	oldSeeders := config.seeders
	config.dns = make(map[string][]dns.RR)
	config.stats = false
	seeder := &dnsseeder{
		name:             "BI3LYX Mainnet",
		dnsHost:          "seed.bi3lyx.com",
		port:             19333,
		requiredServices: wire.ServiceFlag(9),
		ttl:              300,
		theList:          make(map[string]*node),
	}
	seeder.counts.DNSCounts = make([]uint32, maxDNSTypes)
	seeder.theList["8.8.8.8:19333"] = &node{
		na:       wire.NewNetAddressIPPort(net.ParseIP("8.8.8.8"), 19333, wire.ServiceFlag(9)),
		services: wire.ServiceFlag(9),
		status:   statusCG,
		dnsType:  dnsV4Std,
	}
	config.seeders = map[string]*dnsseeder{seeder.name: seeder}
	defer func() {
		config.dns = oldDNS
		config.stats = oldStats
		config.seeders = oldSeeders
	}()
	updateDNS(seeder)

	servers, err := startDNSServers("127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := servers.shutdown(); err != nil {
			t.Errorf("DNS shutdown failed: %v", err)
		}
	}()

	for _, transport := range []struct {
		network string
		address string
	}{
		{"udp", servers.udp.PacketConn.LocalAddr().String()},
		{"tcp", servers.tcp.Listener.Addr().String()},
	} {
		query := new(dns.Msg)
		query.SetQuestion("x9.seed.bi3lyx.com.", dns.TypeA)
		response, _, err := (&dns.Client{Net: transport.network}).Exchange(query, transport.address)
		if err != nil {
			t.Fatalf("DNS %s query failed: %v", transport.network, err)
		}
		if !response.Authoritative || len(response.Answer) != 1 {
			t.Fatalf("DNS %s response = authoritative %t, answers %d; want authoritative with one answer",
				transport.network, response.Authoritative, len(response.Answer))
		}
		if response.Answer[0].Header().Name != "x9.seed.bi3lyx.com." {
			t.Errorf("DNS %s answer owner = %q", transport.network, response.Answer[0].Header().Name)
		}
	}
}

func TestAddNaRejectsNonPublicAndWrongNetworkAddresses(t *testing.T) {
	seeder := &dnsseeder{
		port:    19333,
		maxSize: 10,
		theList: make(map[string]*node),
	}
	for _, ip := range []string{"127.0.0.1", "10.0.0.1", "192.0.2.1", "2001:db8::1"} {
		address := wire.NewNetAddressIPPort(net.ParseIP(ip), 19333, wire.SFNodeNetwork)
		if seeder.addNa(address) {
			t.Errorf("accepted non-public address %s", ip)
		}
	}
	for _, test := range []struct {
		ip   string
		port uint16
	}{
		{"8.8.8.8", 19334},
		{"8.8.8.8", 0},
	} {
		address := wire.NewNetAddressIPPort(net.ParseIP(test.ip), test.port, wire.SFNodeNetwork)
		if seeder.addNa(address) {
			t.Errorf("accepted address %s:%d outside the configured BI3LYX network", test.ip, test.port)
		}
	}
}

func TestP2PCrawlCompletesHandshakeGenesisAndAddressExchange(t *testing.T) {
	header := wire.BlockHeader{
		Version:    1,
		MerkleRoot: *mustHash(t, "96eafe59f7aea0128eae203b905487eadddaad85b8eb304d41050058cfe886f2"),
		Timestamp:  time.Unix(1794250150, 0),
		Bits:       0x1d04d37a,
		Nonce:      249637893,
	}
	genesisHash := header.BlockSha()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()

	seeder := &dnsseeder{
		id:               bi3lyxMagic,
		pver:             70001,
		genesisHash:      &genesisHash,
		requiredServices: wire.ServiceFlag(9),
		maxSize:          1250,
	}
	serverResult := make(chan error, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			serverResult <- err
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(5 * time.Second))

		message, _, err := wire.ReadMessage(conn, seeder.pver, seeder.id)
		if err != nil {
			serverResult <- err
			return
		}
		if _, ok := message.(*wire.MsgVersion); !ok {
			serverResult <- errors.New("crawler did not begin with a version message")
			return
		}

		remoteAddress, err := wire.NewNetAddress(&net.TCPAddr{IP: net.ParseIP("8.8.4.4"), Port: 19333}, wire.ServiceFlag(9))
		if err != nil {
			serverResult <- err
			return
		}
		remoteVersion := wire.NewMsgVersion(remoteAddress, remoteAddress, 12345, 100)
		remoteVersion.Services = wire.ServiceFlag(9)
		if err := wire.WriteMessage(conn, remoteVersion, seeder.pver, seeder.id); err != nil {
			serverResult <- err
			return
		}
		message, _, err = wire.ReadMessage(conn, seeder.pver, seeder.id)
		if err != nil {
			serverResult <- err
			return
		}
		if _, ok := message.(*wire.MsgVerAck); !ok {
			serverResult <- errors.New("crawler did not acknowledge the remote version")
			return
		}
		if err := wire.WriteMessage(conn, wire.NewMsgVerAck(), seeder.pver, seeder.id); err != nil {
			serverResult <- err
			return
		}

		message, _, err = wire.ReadMessage(conn, seeder.pver, seeder.id)
		if err != nil {
			serverResult <- err
			return
		}
		request, ok := message.(*wire.MsgGetHeaders)
		if !ok || len(request.BlockLocatorHashes) != 0 || !request.HashStop.IsEqual(&genesisHash) {
			serverResult <- errors.New("crawler sent an unexpected Genesis header request")
			return
		}
		headers := wire.NewMsgHeaders()
		if err := headers.AddBlockHeader(&header); err != nil {
			serverResult <- err
			return
		}
		if err := wire.WriteMessage(conn, headers, seeder.pver, seeder.id); err != nil {
			serverResult <- err
			return
		}

		message, _, err = wire.ReadMessage(conn, seeder.pver, seeder.id)
		if err != nil {
			serverResult <- err
			return
		}
		if _, ok := message.(*wire.MsgGetAddr); !ok {
			serverResult <- errors.New("crawler did not request peer addresses after Genesis verification")
			return
		}
		addresses := wire.NewMsgAddr()
		if err := addresses.AddAddress(wire.NewNetAddressIPPort(net.ParseIP("1.1.1.1"), 19333, wire.ServiceFlag(9))); err != nil {
			serverResult <- err
			return
		}
		serverResult <- wire.WriteMessage(conn, addresses, seeder.pver, seeder.id)
	}()

	result := &result{node: listener.Addr().String()}
	addresses, crawlErr := crawlIP(seeder, result)
	if crawlErr != nil {
		t.Fatal(crawlErr)
	}
	if len(addresses) != 1 || addresses[0].IP.String() != "1.1.1.1" {
		t.Fatalf("crawler returned addresses %v, want the single peer from the address message", addresses)
	}
	if result.services != wire.ServiceFlag(9) {
		t.Fatalf("remote services = %#x, want %#x", result.services, wire.ServiceFlag(9))
	}
	if err := <-serverResult; err != nil {
		t.Fatal(err)
	}
}

func TestP2PCrawlRejectsPeersMissingRequiredServices(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()

	seeder := &dnsseeder{
		id:               bi3lyxMagic,
		pver:             70001,
		requiredServices: wire.ServiceFlag(9),
	}
	serverResult := make(chan error, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			serverResult <- err
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(5 * time.Second))

		if _, _, err := wire.ReadMessage(conn, seeder.pver, seeder.id); err != nil {
			serverResult <- err
			return
		}
		remoteAddress, err := wire.NewNetAddress(&net.TCPAddr{IP: net.ParseIP("8.8.4.4"), Port: 19333}, wire.SFNodeNetwork)
		if err != nil {
			serverResult <- err
			return
		}
		remoteVersion := wire.NewMsgVersion(remoteAddress, remoteAddress, 12345, 100)
		remoteVersion.Services = wire.SFNodeNetwork
		serverResult <- wire.WriteMessage(conn, remoteVersion, seeder.pver, seeder.id)
	}()

	_, crawlErr := crawlIP(seeder, &result{node: listener.Addr().String()})
	if crawlErr == nil {
		t.Fatal("crawler accepted a peer without all required service bits")
	}
	if err := <-serverResult; err != nil {
		t.Fatal(err)
	}
}

func TestGenesisHeaderVerificationUsesConfiguredHash(t *testing.T) {
	merkleRoot, err := wire.NewShaHashFromStr("96eafe59f7aea0128eae203b905487eadddaad85b8eb304d41050058cfe886f2")
	if err != nil {
		t.Fatal(err)
	}
	matchingHeader := wire.BlockHeader{
		Version:    1,
		MerkleRoot: *merkleRoot,
		Timestamp:  time.Unix(1794250150, 0),
		Bits:       0x1d04d37a,
		Nonce:      249637893,
	}
	expectedHash := matchingHeader.BlockSha()
	differentHeader := matchingHeader
	differentHeader.Nonce++
	differentHash := differentHeader.BlockSha()
	if expectedHash.IsEqual(&differentHash) {
		t.Fatal("test headers unexpectedly have the same hash")
	}

	for _, test := range []struct {
		name      string
		header    wire.BlockHeader
		wantError bool
	}{
		{"matching configured header", matchingHeader, false},
		{"different header", differentHeader, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			client, server := net.Pipe()
			defer client.Close()
			defer server.Close()
			_ = client.SetDeadline(time.Now().Add(2 * time.Second))
			_ = server.SetDeadline(time.Now().Add(2 * time.Second))

			seeder := &dnsseeder{
				id:          bi3lyxMagic,
				pver:        70001,
				genesisHash: &expectedHash,
			}
			serverErr := make(chan error, 1)
			go func() {
				message, _, err := wire.ReadMessage(server, seeder.pver, seeder.id)
				if err != nil {
					serverErr <- err
					return
				}
				request, ok := message.(*wire.MsgGetHeaders)
				if !ok || len(request.BlockLocatorHashes) != 0 || !request.HashStop.IsEqual(&expectedHash) {
					serverErr <- errors.New("unexpected getheaders request")
					return
				}
				headers := wire.NewMsgHeaders()
				if err := headers.AddBlockHeader(&test.header); err != nil {
					serverErr <- err
					return
				}
				serverErr <- wire.WriteMessage(server, headers, seeder.pver, seeder.id)
			}()

			err := verifyGenesisHeader(client, seeder)
			if (err != nil) != test.wantError {
				t.Fatalf("verifyGenesisHeader error = %v, wantError %t", err, test.wantError)
			}
			if serverErr := <-serverErr; serverErr != nil {
				t.Fatal(serverErr)
			}
		})
	}
}

func mustHash(t *testing.T, value string) *wire.ShaHash {
	t.Helper()
	hash, err := wire.NewShaHashFromStr(value)
	if err != nil {
		t.Fatal(err)
	}
	return hash
}
