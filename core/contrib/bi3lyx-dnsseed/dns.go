package main

import (
	"errors"
	"fmt"
	"log"
	"net"
	"strconv"
	"strings"

	"github.com/btcsuite/btcd/wire"
	"github.com/miekg/dns"
)

// updateDNS updates the current slices of dns.RR so incoming requests get a
// fast answer
func updateDNS(s *dnsseeder) {

	var rr4std, rr4non, rr6std, rr6non []dns.RR

	s.mtx.RLock()

	// loop over each dns recprd type we need
	for t := range []int{dnsV4Std, dnsV4Non, dnsV6Std, dnsV6Non} {
		// FIXME above needs to be convertwd into one scan of theList if possible

		numRR := 0

		for _, nd := range s.theList {
			// when we reach max exit
			if numRR >= 25 {
				break
			}

			if nd.status != statusCG ||
				nd.na.Port != s.port ||
				nd.services&s.requiredServices != s.requiredServices {
				continue
			}

			if t == dnsV4Std || t == dnsV4Non {
				if t == dnsV4Std && nd.dnsType == dnsV4Std {
					r := new(dns.A)
					r.Hdr = dns.RR_Header{Name: s.dnsHost + ".", Rrtype: dns.TypeA, Class: dns.ClassINET, Ttl: s.ttl}
					r.A = nd.na.IP
					rr4std = append(rr4std, r)
					numRR++
				}

				// if the node is using a non standard port then add the encoded port info to DNS
				if t == dnsV4Non && nd.dnsType == dnsV4Non {
					r := new(dns.A)
					r.Hdr = dns.RR_Header{Name: "nonstd." + s.dnsHost + ".", Rrtype: dns.TypeA, Class: dns.ClassINET, Ttl: s.ttl}
					r.A = nd.na.IP
					rr4non = append(rr4non, r)
					numRR++
					r = new(dns.A)
					r.Hdr = dns.RR_Header{Name: "nonstd." + s.dnsHost + ".", Rrtype: dns.TypeA, Class: dns.ClassINET, Ttl: s.ttl}
					r.A = nd.nonstdIP
					rr4non = append(rr4non, r)
					numRR++
				}
			}
			if t == dnsV6Std || t == dnsV6Non {
				if t == dnsV6Std && nd.dnsType == dnsV6Std {
					r := new(dns.AAAA)
					r.Hdr = dns.RR_Header{Name: s.dnsHost + ".", Rrtype: dns.TypeAAAA, Class: dns.ClassINET, Ttl: s.ttl}
					r.AAAA = nd.na.IP
					rr6std = append(rr6std, r)
					numRR++
				}
				// if the node is using a non standard port then add the encoded port info to DNS
				if t == dnsV6Non && nd.dnsType == dnsV6Non {
					r := new(dns.AAAA)
					r.Hdr = dns.RR_Header{Name: "nonstd." + s.dnsHost + ".", Rrtype: dns.TypeAAAA, Class: dns.ClassINET, Ttl: s.ttl}
					r.AAAA = nd.na.IP
					rr6non = append(rr6non, r)
					numRR++
					r = new(dns.AAAA)
					r.Hdr = dns.RR_Header{Name: "nonstd." + s.dnsHost + ".", Rrtype: dns.TypeAAAA, Class: dns.ClassINET, Ttl: s.ttl}
					r.AAAA = nd.nonstdIP
					rr6non = append(rr6non, r)
					numRR++
				}
			}

		}

	}

	s.mtx.RUnlock()

	config.dnsmtx.Lock()

	// update the map holding the details for this seeder
	for t := range []int{dnsV4Std, dnsV4Non, dnsV6Std, dnsV6Non} {
		switch t {
		case dnsV4Std:
			config.dns[s.dnsHost+".A"] = rr4std
		case dnsV4Non:
			config.dns["nonstd."+s.dnsHost+".A"] = rr4non
		case dnsV6Std:
			config.dns[s.dnsHost+".AAAA"] = rr6std
		case dnsV6Non:
			config.dns["nonstd."+s.dnsHost+".AAAA"] = rr6non
		}
	}

	config.dnsmtx.Unlock()

	if config.stats {
		s.counts.mtx.RLock()
		log.Printf("%s - DNS available: v4std: %v v4non: %v v6std: %v v6non: %v\n", s.name, len(rr4std), len(rr4non), len(rr6std), len(rr6non))
		log.Printf("%s - DNS counts: v4std: %v v4non: %v v6std: %v v6non: %v total: %v\n",
			s.name,
			s.counts.DNSCounts[dnsV4Std],
			s.counts.DNSCounts[dnsV4Non],
			s.counts.DNSCounts[dnsV6Std],
			s.counts.DNSCounts[dnsV6Non],
			s.counts.DNSCounts[dnsV4Std]+s.counts.DNSCounts[dnsV4Non]+s.counts.DNSCounts[dnsV6Std]+s.counts.DNSCounts[dnsV6Non])

		s.counts.mtx.RUnlock()

	}
}

// handleDNS processes a DNS request from remote client and returns
// a list of current ip addresses that the crawlers consider current.
func handleDNS(w dns.ResponseWriter, r *dns.Msg) {

	m := &dns.Msg{MsgHdr: dns.MsgHdr{
		Authoritative:      true,
		RecursionAvailable: false,
	}}
	m.SetReply(r)
	if len(r.Question) != 1 {
		m.SetRcode(r, dns.RcodeFormatError)
		if err := w.WriteMsg(m); err != nil {
			log.Printf("Failed to write malformed DNS query response: %v", err)
		}
		return
	}

	var qtype string
	question := r.Question[0]

	switch question.Qtype {
	case dns.TypeA:
		qtype = "A"
	case dns.TypeAAAA:
		qtype = "AAAA"
	case dns.TypeTXT:
		qtype = "TXT"
	case dns.TypeMX:
		qtype = "MX"
	case dns.TypeNS:
		qtype = "NS"
	default:
		qtype = "UNKNOWN"
	}

	m.Answer = dnsAnswers(question.Name, qtype)

	if err := w.WriteMsg(m); err != nil {
		log.Printf("Failed to write DNS response: %v", err)
	}

	if config.debug {
		log.Printf("debug - DNS response Type: standard  To IP: %s  Query Type: %s\n", w.RemoteAddr().String(), qtype)
	}
	updateDNSCounts(question.Name, qtype)
}

func getSeederForDNSName(name string) *dnsseeder {
	query := strings.TrimSuffix(strings.ToLower(name), ".")
	for _, s := range config.seeders {
		host := strings.TrimSuffix(strings.ToLower(s.dnsHost), ".")
		if query == host || strings.HasSuffix(query, "."+host) {
			return s
		}
	}
	return nil
}

func isSupportedServiceQuery(name, dnsHost string, required wire.ServiceFlag) bool {
	query := strings.TrimSuffix(strings.ToLower(name), ".")
	host := strings.TrimSuffix(strings.ToLower(dnsHost), ".")
	if query == host {
		return true
	}
	dot := strings.IndexByte(query, '.')
	if dot < 0 || query[dot+1:] != host || dot < 2 || query[0] != 'x' {
		return false
	}
	flags, err := strconv.ParseUint(query[1:dot], 16, 64)
	return err == nil && wire.ServiceFlag(flags) == required
}

func dnsAnswers(name, qtype string) []dns.RR {
	s := getSeederForDNSName(name)
	if s == nil || !isSupportedServiceQuery(name, s.dnsHost, s.requiredServices) {
		return nil
	}

	config.dnsmtx.RLock()
	defer config.dnsmtx.RUnlock()

	records := config.dns[strings.ToLower(s.dnsHost)+"."+qtype]
	answers := make([]dns.RR, 0, len(records))
	for _, record := range records {
		answer := dns.Copy(record)
		answer.Header().Name = name
		answers = append(answers, answer)
	}
	return answers
}

type dnsServerSet struct {
	udp    *dns.Server
	tcp    *dns.Server
	errors chan error
}

func startDNSServers(address string) (*dnsServerSet, error) {
	packetConn, err := net.ListenPacket("udp", address)
	if err != nil {
		return nil, fmt.Errorf("listening for DNS over UDP on %s: %w", address, err)
	}

	tcpListener, err := net.Listen("tcp", packetConn.LocalAddr().String())
	if err != nil {
		packetConn.Close()
		return nil, fmt.Errorf("listening for DNS over TCP on %s: %w", packetConn.LocalAddr(), err)
	}

	ready := make(chan struct{}, 1)
	mux := dns.NewServeMux()
	mux.HandleFunc(".", handleDNS)
	servers := &dnsServerSet{
		errors: make(chan error, 2),
	}
	servers.tcp = &dns.Server{Listener: tcpListener, Handler: mux, NotifyStartedFunc: func() { ready <- struct{}{} }}
	go func() {
		err := servers.tcp.ActivateAndServe()
		if err == nil {
			err = errors.New("server stopped unexpectedly")
		}
		servers.errors <- fmt.Errorf("DNS over TCP: %w", err)
	}()

	select {
	case <-ready:
	case err := <-servers.errors:
		packetConn.Close()
		tcpListener.Close()
		return nil, err
	}

	ready = make(chan struct{}, 1)
	servers.udp = &dns.Server{PacketConn: packetConn, Handler: mux, NotifyStartedFunc: func() { ready <- struct{}{} }}
	go func() {
		err := servers.udp.ActivateAndServe()
		if err == nil {
			err = errors.New("server stopped unexpectedly")
		}
		servers.errors <- fmt.Errorf("DNS over UDP: %w", err)
	}()
	select {
	case <-ready:
	case err := <-servers.errors:
		_ = servers.tcp.Shutdown()
		packetConn.Close()
		tcpListener.Close()
		return nil, err
	}

	return servers, nil
}

func (s *dnsServerSet) shutdown() error {
	var shutdownErrors []string
	if err := s.udp.Shutdown(); err != nil {
		shutdownErrors = append(shutdownErrors, fmt.Sprintf("UDP: %v", err))
	}
	if err := s.tcp.Shutdown(); err != nil {
		shutdownErrors = append(shutdownErrors, fmt.Sprintf("TCP: %v", err))
	}
	if len(shutdownErrors) != 0 {
		return fmt.Errorf("shutting down DNS listeners: %s", strings.Join(shutdownErrors, "; "))
	}
	return nil
}

/*

 */
