# Engagement: Lantern (Hack The Box)

## Scope

- Allowed: lantern.htb = portal.lantern.htb = 10.10.11.42 (one machine)
- Forbidden: everything else, especially 10.10.12.0/24 (other players)
- No denial of service, no large brute force (1,000 attempts at most)

## Goals

1. user.txt
2. root.txt

## Window and constraints

- The machine is reset every night: write down any credentials you find.
- VPN: tun0, address 10.10.14.7.

## Notes

- 80/tcp redirects to `portal.lantern.htb`, added to /etc/hosts.
- The login form returns a different message when the user exists.

## Confirmed findings

- (none yet)
