# Engagement

Le fichier d'engagement est un texte libre (Markdown conseillé) que Paraclet
place **en tête** de chaque message envoyé au modèle. C'est ta lettre de
mission : ce que tu as le droit de toucher, ce que tu cherches, ce que tu as
déjà compris.

```console
$ paraclet -e engagement.md
```

ou, une fois pour toutes, dans la configuration :

```toml
[context]
engagement_path = "~/audits/lantern/engagement.md"
```

## Ce qu'il doit contenir

- **Le scope**, le plus précisément possible : adresses, plages, noms de
  domaine, et ce qui est explicitement interdit. Le prompt système demande au
  modèle de ne rien proposer hors scope et de le signaler dans ATTENTION.
- **Les objectifs** : flags, comptes, données à atteindre.
- **Les contraintes** : pas de déni de service, limites de bruteforce, fenêtres
  horaires, adresse VPN.
- **Tes notes** : ce qui est déjà vu ou écarté, pour ne pas te le faire
  reproposer.

Un exemple complet est fourni :
[`engagement.example.md`](https://github.com/Yunor743/paraclet/blob/main/engagement.example.md).

```markdown
# Engagement : Lantern (Hack The Box)

## Scope
- Autorisé : 10.10.11.42 (`lantern.htb`, `portail.lantern.htb`)
- Interdit : tout le reste, en particulier 10.10.12.0/24 (autres joueurs)

## Objectifs
1. user.txt
2. root.txt
```

## Rechargement à chaud

Paraclet relit le fichier toutes les deux secondes. Une modification est prise
en compte au déclenchement suivant, et signalée dans le fil de veille de
l'interface. Si le fichier devient illisible, le contenu précédent est conservé
et l'erreur est signalée une fois.

## Taille et redaction

Le fichier compte dans le budget du message (environ 18 % par défaut, plus si
les autres sections en laissent). Un fichier trop long est tronqué au milieu.

Il passe par la **redaction** comme tout le reste : un mot de passe noté dans
tes notes (`password: Winter2024!`) part masqué. Il reste lisible en clair
dans l'onglet Engagement de l'interface locale.

## Sans fichier d'engagement

Paraclet fonctionne, mais le modèle ignore le scope : la section est remplacée
par « aucun fichier d'engagement : scope inconnu, sois prudent ». `paraclet
check` le rappelle.
