package main

import (
	"errors"
	"log"
	"net"
	"strconv"
	"strings"
	"time"

	"github.com/btcsuite/btcd/wire"
)

type crawlError struct {
	errLoc string
	Err    error
}

// Error returns a formatted error about a crawl
func (e *crawlError) Error() string {
	return "err: " + e.errLoc + ": " + e.Err.Error()
}

// crawlNode runs in a goroutine, crawls the remote ip and updates the master
// list of currently active addresses
func crawlNode(rc chan *result, s *dnsseeder, nd *node) {

	res := &result{
		node: net.JoinHostPort(nd.na.IP.String(), strconv.Itoa(int(nd.na.Port))),
	}

	// connect to the remote ip and ask them for their addr list
	res.nas, res.msg = crawlIP(s, res)

	// all done so push the result back to the seeder.
	//This will block until the seeder reads the result
	rc <- res

	// goroutine will end and be cleaned up
}

// crawlIP retrievs a slice of ip addresses from a client
func crawlIP(s *dnsseeder, r *result) ([]*wire.NetAddress, *crawlError) {

	conn, err := net.DialTimeout("tcp", r.node, time.Second*10)
	if err != nil {
		if config.debug {
			log.Printf("%s - debug - Could not connect to %s - %v\n", s.name, r.node, err)
		}
		return nil, &crawlError{"", err}
	}

	defer conn.Close()
	if config.debug {
		log.Printf("%s - debug - Connected to remote address: %s\n", s.name, r.node)
	}

	// set a deadline for all comms to be done by. After this all i/o will error
	if err := conn.SetDeadline(time.Now().Add(time.Second * maxTo)); err != nil {
		return nil, &crawlError{"setting connection deadline", err}
	}

	meAddr, youAddr := conn.LocalAddr(), conn.RemoteAddr()
	me := wire.NewNetAddress(meAddr.(*net.TCPAddr), wire.SFNodeNetwork)
	you := wire.NewNetAddress(youAddr.(*net.TCPAddr), wire.SFNodeNetwork)
	msgver := wire.NewMsgVersion(me, you, nounce, 0)

	err = wire.WriteMessage(conn, msgver, s.pver, s.id)
	if err != nil {
		return nil, &crawlError{"Write Version Message", err}
	}

	if err := completeHandshake(conn, s, r); err != nil {
		return nil, &crawlError{"completing P2P version handshake", err}
	}

	if err := verifyGenesisHeader(conn, s); err != nil {
		return nil, &crawlError{"verifying BI3LYX Genesis header", err}
	}

	// if we get this far and if the seeder is full then don't ask for addresses. This will reduce bandwith usage while still
	// confirming that we can connect to the remote node
	s.mtx.RLock()
	seederFull := len(s.theList) >= s.maxSize
	s.mtx.RUnlock()
	if seederFull {
		return nil, nil
	}
	// send getaddr command
	msgGetAddr := wire.NewMsgGetAddr()

	err = wire.WriteMessage(conn, msgGetAddr, s.pver, s.id)
	if err != nil {
		return nil, &crawlError{"writing Addr message to remote client", err}
	}

	for c := 0; c < 25; c++ {
		msg, _, err := wire.ReadMessage(conn, s.pver, s.id)
		if skippableMessageError(err) {
			// The payload was consumed; skip messages this crawler does not need.
			continue
		}
		if err != nil {
			return nil, &crawlError{"reading peer address response", err}
		}
		switch msg := msg.(type) {
		case *wire.MsgAddr:
			if config.debug {
				log.Printf("%s - debug - %s - received valid addr message\n", s.name, r.node)
			}
			return msg.AddrList, nil
		default:
			if config.debug {
				log.Printf("%s - debug - %s - ignoring message - %v\n", s.name, r.node, msg.Command())
			}
		}
	}

	// received too many messages before requested Addr
	return nil, &crawlError{"message loop - did not receive remote addresses in first 25 messages from remote client", errors.New("")}
}

func completeHandshake(conn net.Conn, s *dnsseeder, r *result) error {
	var remoteVersion *wire.MsgVersion
	sentVerAck := false
	receivedVerAck := false

	for i := 0; i < 25 && (remoteVersion == nil || !receivedVerAck); i++ {
		msg, _, err := wire.ReadMessage(conn, s.pver, s.id)
		if skippableMessageError(err) {
			// The payload was consumed; skip messages this crawler does not need.
			continue
		}
		if err != nil {
			return err
		}

		switch msg := msg.(type) {
		case *wire.MsgVersion:
			if remoteVersion != nil {
				return errors.New("peer sent more than one version message")
			}
			if msg.ProtocolVersion < int32(wire.BIP0037Version) {
				return errors.New("peer protocol version does not support configured address exchange")
			}
			if msg.Services&s.requiredServices != s.requiredServices {
				return errors.New("peer does not advertise all required services")
			}
			remoteVersion = msg
			r.version = msg.ProtocolVersion
			r.services = msg.Services
			r.lastBlock = msg.LastBlock
			r.strVersion = msg.UserAgent

			if !sentVerAck {
				if err := wire.WriteMessage(conn, wire.NewMsgVerAck(), s.pver, s.id); err != nil {
					return err
				}
				sentVerAck = true
			}
		case *wire.MsgVerAck:
			receivedVerAck = true
		default:
			if config.debug {
				log.Printf("%s - debug - %s - ignoring handshake message - %v\n", s.name, r.node, msg.Command())
			}
		}
	}

	if remoteVersion == nil {
		return errors.New("peer did not send a version message")
	}
	if !receivedVerAck {
		return errors.New("peer did not acknowledge the version handshake")
	}
	if config.debug {
		log.Printf("%s - debug - %s - completed version handshake (%d)\n", s.name, r.node, r.version)
	}
	return nil
}

func verifyGenesisHeader(conn net.Conn, s *dnsseeder) error {
	if s.genesisHash == nil {
		return errors.New("no trusted Genesis hash configured")
	}

	request := wire.NewMsgGetHeaders()
	request.ProtocolVersion = wire.ProtocolVersion
	request.HashStop = *s.genesisHash
	if err := wire.WriteMessage(conn, request, s.pver, s.id); err != nil {
		return err
	}

	for i := 0; i < 25; i++ {
		msg, _, err := wire.ReadMessage(conn, s.pver, s.id)
		if skippableMessageError(err) {
			// The payload was consumed; skip messages this crawler does not need.
			continue
		}
		if err != nil {
			return err
		}
		headers, ok := msg.(*wire.MsgHeaders)
		if !ok {
			continue
		}
		if len(headers.Headers) != 1 {
			return errors.New("peer does not have the configured Genesis block in its active chain")
		}
		headerHash := headers.Headers[0].BlockHash()
		if !headerHash.IsEqual(s.genesisHash) {
			return errors.New("peer does not have the configured Genesis block in its active chain")
		}
		return nil
	}
	return errors.New("peer did not return the requested Genesis header")
}

/*

 */

// skippableMessageError reports whether a wire.ReadMessage error left the
// stream aligned on the next message, so the crawler can ignore it: either an
// unknown command, or a known command (feefilter, sendcmpct, ...) that fails to
// decode at the crawler's protocol version after its payload was fully read.
func skippableMessageError(err error) bool {
	if errors.Is(err, wire.ErrUnknownMessage) {
		return true
	}
	var msgErr *wire.MessageError
	return errors.As(err, &msgErr) && strings.HasSuffix(msgErr.Func, ".BtcDecode")
}
