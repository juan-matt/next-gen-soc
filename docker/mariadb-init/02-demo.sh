#!/bin/sh
# Runs once on first DB start: create the demo databases (Other > Demo
# Environment) and grant the app user.
mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" <<SQL
CREATE DATABASE IF NOT EXISTS \`demc_demo\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS \`demc_demo_mdr\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON \`demc_demo\`.* TO '$MARIADB_USER'@'%';
GRANT ALL PRIVILEGES ON \`demc_demo_mdr\`.* TO '$MARIADB_USER'@'%';
FLUSH PRIVILEGES;
SQL
