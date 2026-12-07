<?php
// Configuration. Values come from environment variables when the host provides them,
// otherwise the local defaults (SQLite file next to the API) are used.
return [
    'driver'   => getenv('FF_DB_DRIVER') ?: 'sqlite',
    'sqlite'   => getenv('FF_DB_PATH') ?: __DIR__ . '/../data/app.sqlite',
    'host'     => getenv('FF_DB_HOST') ?: 'localhost',
    'name'     => getenv('FF_DB_NAME') ?: 'fishfarm',
    'user'     => getenv('FF_DB_USER') ?: 'root',
    'pass'     => getenv('FF_DB_PASS') ?: '',
    'port'     => getenv('FF_DB_PORT') ?: '3306',
    'admin_user' => getenv('FF_ADMIN_USER') ?: 'admin',
    'admin_pass' => getenv('FF_ADMIN_PASS') ?: 'demo1234',
    'install_key' => getenv('FF_INSTALL_KEY') ?: '',
    'allowed_origin' => getenv('FF_CORS_ORIGIN') ?: '',
];
