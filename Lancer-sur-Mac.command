#!/bin/zsh
set -e
cd -- "$(dirname -- "$0")"
print 'BébéSuivi va s’ouvrir dans votre navigateur.'
print 'Gardez cette fenêtre ouverte. Pour arrêter : Ctrl + C.'
if command -v node >/dev/null 2>&1; then
  (sleep 1; open 'http://127.0.0.1:4173') &
  exec node server.mjs
elif command -v python3 >/dev/null 2>&1; then
  (sleep 1; open 'http://127.0.0.1:4173') &
  exec python3 -m http.server 4173 --bind 127.0.0.1
else
  print 'Installez Node.js depuis https://nodejs.org puis relancez ce fichier.'
  read '?Appuyez sur Entrée pour fermer.'
fi
