# Развёртывание

## Топология

```
                    ┌──────────────┐
   Интернет ───────►│ Балансировщик │  терминация TLS
                    └───────┬───────┘
                            │
                     ┌──────▼──────┐
                     │ Nginx       │  маршруты · кэш · подписанные URL видео
                     └──┬───┬───┬──┘
                        │   │   │
              ┌─────────▼┐ ┌▼──────────┐ ┌▼──────────┐
              │ web × N  │ │ admin × 1 │ │ api × N   │
              └──────────┘ └───────────┘ └─┬───────┬─┘
                                            │       │
                                  ┌─────────▼┐ ┌────▼─────┐
                                  │ Postgres │ │  Redis   │
                                  └──────────┘ └──────────┘
              ┌──────────────────────────────────────────────┐
              │ CDN / видео-origin (манифесты HLS + сегменты) │
              └──────────────────────────────────────────────┘
```

## Docker Compose

```bash
cp .env.example .env
# Сгенерируйте настоящие секреты:
for key in JWT_SECRET JWT_REFRESH_SECRET COOKIE_SECRET VIDEO_SIGNING_KEY ANALYTICS_SALT; do
  echo "$key=$(openssl rand -base64 48)"
done

docker compose up -d --build
docker compose logs -f api
```

Всё отдаётся через Nginx на порту `HTTP_PORT` (по умолчанию 8080):

| Путь                                | Куда идёт                         |
| ----------------------------------- | --------------------------------- |
| `/`                                 | web                               |
| `/admin/`                           | admin                             |
| `/api/`                             | api                               |
| `/api/placeholder/`, `/api/static/` | api, с кэшированием на edge       |
| `/vod/`                             | видео-origin, с проверкой подписи |
| `/healthz`                          | сам Nginx                         |

Масштабирование слоёв без состояния:

```bash
docker compose up -d --scale api=3 --scale web=2
```

Postgres и Redis здесь в одном экземпляре. Для продакшена используйте
управляемые сервисы или репликацию и направьте на них `DATABASE_URL` /
`REDIS_URL`.

## Миграции

Entrypoint API выполняет `prisma migrate deploy` при старте
(`RUN_MIGRATIONS=true`); команда идемпотентна и никогда не создаёт новые
миграции.

При нескольких репликах API лучше сделать отдельный шаг релиза, чтобы миграцию
выполнял ровно один процесс:

```bash
RUN_MIGRATIONS=false docker compose up -d api
docker compose run --rm -e RUN_MIGRATIONS=true api pnpm exec prisma migrate deploy
```

Загрузить демо-каталог один раз (никогда в продакшене):

```bash
RUN_SEED=true docker compose up -d api
```

## Nginx и видео-origin

Ключ подписи нужно подставить в конфигурацию — nginx не умеет читать секрет из
окружения:

```bash
sed "s|__VIDEO_SIGNING_KEY__|${VIDEO_SIGNING_KEY}|" \
  infra/nginx/nginx.conf > /tmp/nginx.conf
# монтируйте /tmp/nginx.conf вместо шаблона
```

Либо подставляйте его при сборке образа или на шаге управления конфигурацией.
Готовый файл не должен попадать в систему контроля версий.

Смонтируйте упакованный результат HLS в `/srv/vod` (`VOD_DIR`, по умолчанию
`./storage/vod`):

```
storage/vod/
  my-film/
    master.m3u8
    0/stream.m3u8  0/seg-0001.ts …
    1/stream.m3u8  …
```

Затем задайте у варианта качества `hlsUrl` равным `/my-film/master.m3u8`
(относительный путь → будет подписан) и `VIDEO_CDN_BASE_URL=https://your-host/vod`.

Если вместо этого используется CDN: направьте на него `VIDEO_CDN_BASE_URL`,
уберите блок `location /vod/` и реализуйте собственную схему подписи этого CDN в
`VideoProvider`.

## TLS

Либо терминируйте на балансировщике (самый простой путь — оставить Nginx на
порту 80 внутри сети), либо добавьте сертификат в Nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name streambox.example;
    ssl_certificate     /etc/letsencrypt/live/streambox.example/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/streambox.example/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    # … блоки location из infra/nginx/nginx.conf …
}
server {
    listen 80;
    server_name streambox.example;
    return 301 https://$host$request_uri;
}
```

Когда TLS работает, выставьте `COOKIE_SECURE=true`, реальный `COOKIE_DOMAIN` и
`CORS_ORIGINS` с точными https-origin'ами.

## Чек-лист перед продакшеном

**Секреты и конфигурация**

- [ ] Новые `JWT_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`,
      `VIDEO_SIGNING_KEY`, `ANALYTICS_SALT` (API отвергает примерные значения)
- [ ] `NODE_ENV=production`, `COOKIE_SECURE=true`, реальный `COOKIE_DOMAIN`
- [ ] `CORS_ORIGINS` ограничен вашими origin'ами
- [ ] `PUBLIC_API_URL`, `WEB_URL`, `NUXT_PUBLIC_*` указывают на реальные хосты

**Провайдеры**

- [ ] `VIDEO_PROVIDER` и учётные данные; `VIDEO_CDN_BASE_URL` доступен
- [ ] `AD_PROVIDER` и `AD_CLIENT_ID`; пути рекламных блоков заданы у каждого места
- [ ] `PAYMENT_PROVIDER=stripe` с идентификаторами цен и секретом вебхука;
      вебхук направлен на `POST /subscription/webhook`
- [ ] `STORAGE_PROVIDER=s3` с бакетом и учётными данными
- [ ] `MAIL_PROVIDER=smtp` (иначе ссылки сброса дойдут только до лога)

**Контент и политика**

- [ ] Демо-тайтлы удалены, реальный каталог опубликован
- [ ] У каждого тайтла заполнен `licenseNote`
- [ ] Политика частоты рекламы просмотрена
- [ ] Юридические страницы проверены юристом для вашей юрисдикции

**Эксплуатация**

- [ ] Бэкапы Postgres с _проверенным_ восстановлением
- [ ] `scripts/maintenance.mjs` поставлен в расписание
- [ ] Отправка логов настроена (API пишет структурированный JSON)
- [ ] Алерты на `/health/ready`, долю ошибок и p95 задержки
- [ ] `pnpm audit --prod` в CI

## Проверки состояния

| Эндпоинт            | Для чего                                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`       | Живость — при отказе перезапустить контейнер                                                                                     |
| `GET /health/ready` | Готовность — при отказе вывести из ротации; 503, если недоступен Postgres, состояние Redis сообщается, но не считается критичным |

## Наблюдаемость

API пишет одну структурированную строку на запрос с `requestId`, `userId`,
`method`, `path`, `statusCode` и `durationMs`; у ошибок тот же `errorId`, что
возвращается клиенту, поэтому жалоба пользователя напрямую отображается в строку
лога. В продакшене ставьте `LOG_LEVEL=info` (`debug` шумный, `trace` логирует
SQL).

Стоит завести алерты на: долю `AD_ERROR` (сломанный креатив или сбой сети),
`auth.refresh_reuse_detected` (возможная кража токена), отказы готовности, p95
на `/watch/:id`.

## Задача обслуживания

```bash
node scripts/maintenance.mjs
# или внутри compose:
docker compose exec api node dist/../../../scripts/maintenance.mjs
```

Удаляет истёкшие и отозванные токены и закрывает просроченные подписки. Раз в
сутки более чем достаточно. Истечение подписки также применяется лениво при
чтении, поэтому пропущенный запуск никогда не даёт бесплатный Premium.

## Обновление без простоя

1. Соберите и загрузите новые образы.
2. Выполните миграции отдельным шагом (они должны быть обратно совместимы с
   работающей версией — добавляйте колонки до того, как начнёте их
   использовать, и удаляйте на релиз позже).
3. Обновляйте `api`, затем `web`/`admin`.
4. Прежде чем продолжать, следите за `/health/ready` и долей ошибок.

Поскольку API не хранит состояния, а сессии живут в Postgres, поочерёдный
перезапуск никого не выкидывает из аккаунта.

## Где окажется узкое место

| Симптом                    | Куда смотреть                                                      |
| -------------------------- | ------------------------------------------------------------------ |
| Медленный каталог          | Доля попаданий в Redis, затем индексы `(status, …)`                |
| Медленный поиск            | Есть ли индексы pg_trgm? Сделайте `EXPLAIN` запроса с ILIKE        |
| Медленный дашборд          | Перенесите отчётность на read-реплику; агрегируйте таблицы событий |
| Плеер буферизует           | Видео-CDN, а не API — API лишь выпускает URL                       |
| Высокая загрузка CPU у API | Добавьте реплики; сверьте стоимость Argon2 с вашей частотой входов |
