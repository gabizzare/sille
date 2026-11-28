#!/bin/zsh
set -e
cd -- "$(dirname -- "$0")"
print 'BébéSuivi va s’ouvrir dans votre navigateur.'
print 'Gardez cette fenêtre ouverte. Pour arrêter : Ctrl + C.'
if command -v node >/dev/null 2>&1 && node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || major === 22 && minor >= 13 ? 0 : 1)'; then
  print 'Pour la première connexion, créez une invitation avec npm run invite:admin -- votre-adresse@example.org.'
  (sleep 1; open 'http://127.0.0.1:4173') &
  exec node --env-file-if-exists=.env server.mjs
else
  print 'Installez Node.js 22.13 ou plus récent depuis https://nodejs.org puis relancez ce fichier.'
  read '?Appuyez sur Entrée pour fermer.'
fi
