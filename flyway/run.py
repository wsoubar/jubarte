"""Executa Flyway no destino Jubarte com credenciais locais, sem imprimi-las."""
import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlsplit

root = Path(__file__).resolve().parent.parent
if len(sys.argv) != 2 or sys.argv[1] not in {"info", "validate", "migrate"}:
    raise SystemExit("Uso: python3 flyway/run.py info|validate|migrate")
values = {}
for line in (root / ".migration-private/flyway.env").read_text().splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("\"'")
url = values["FLYWAY_URL"].removeprefix("jdbc:")
parts = urlsplit(url)
if parts.hostname != "db.omduuwlmkyfdupzgqtpq.supabase.co" or parts.path != "/postgres" or parts.username or parts.password:
    raise SystemExit("Destino inesperado; nenhuma operação executada.")
if parts.query:
    raise SystemExit("Use URL sem parâmetros; o executor define TLS e timeout.")
url = "jdbc:" + url + "?sslmode=require&connectTimeout=10&socketTimeout=60"
env = os.environ.copy()
env.update(FLYWAY_URL=url, FLYWAY_USER=values["FLYWAY_USER"], FLYWAY_PASSWORD=values["FLYWAY_PASSWORD"])
result = subprocess.run(["mvn", "-f", str(root / "flyway/pom.xml"), "org.flywaydb:flyway-maven-plugin:12.11.0:" + sys.argv[1]], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
print(result.stdout.replace(values["FLYWAY_PASSWORD"], "[oculto]").replace(url, "[conexão privada]"))
raise SystemExit(result.returncode)
