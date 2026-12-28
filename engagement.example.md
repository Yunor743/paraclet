# Engagement : Lantern (Hack The Box)

## Scope

- Autorisé : 10.10.11.42 (`lantern.htb`, `portail.lantern.htb`)
- Interdit : tout le reste, en particulier 10.10.12.0/24 (autres joueurs)
- Pas de déni de service, pas de bruteforce massif (au plus 1 000 essais)

## Objectifs

1. user.txt
2. root.txt

## Fenêtre et contraintes

- Machine réinitialisée chaque nuit : noter les identifiants trouvés.
- VPN : tun0, adresse 10.10.14.7.

## Notes

- 80/tcp redirige vers `portail.lantern.htb` : ajouté à /etc/hosts.
- Le formulaire de connexion renvoie un message différent si l'utilisateur existe.

## Constats confirmés

- (vide)
