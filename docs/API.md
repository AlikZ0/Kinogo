# Справочник API

Базовый URL: `http://localhost:4000` при разработке, `/api` за Nginx.

## Соглашения

- JSON на входе, JSON на выходе. `Content-Type: application/json`.
- **Аутентификация**: `Authorization: Bearer <accessToken>`. Refresh-токен — это
  httpOnly cookie (`sb_refresh`), которая ротируется при каждом использовании.
- **CSRF**: эндпоинты, принимающие cookie обновления _как единственный
  credential_ (`/auth/refresh`, `/auth/logout`), требуют double-submit заголовок
  `X-CSRF-Token`, совпадающий с читаемой cookie `sb_csrf`. Запросам с
  Bearer-аутентификацией он не нужен.
- **Согласие**: передавайте `X-Consent: analytics=1,advertising=0` (или cookie
  `sb_consent`). Без согласия на рекламу API не станет обращаться к рекламной
  сети.
- **Идентификатор сессии**: передавайте `X-Session-Id: <random>`. Хранится
  только посоленный хеш; он обеспечивает ограничение частоты рекламы и
  псевдонимную аналитику.
- **Корреляция**: передайте `X-Request-Id`, и он будет возвращён и залогирован.

### Конверт ошибки

Любая ошибка выглядит одинаково:

```json
{
  "error": {
    "code": "PREMIUM_REQUIRED",
    "message": "This title requires a Premium subscription",
    "errorId": "3f9c…",
    "details": [{ "path": "password", "message": "…" }]
  }
}
```

`errorId` попадает и в лог сервера. `details` присутствует при ошибках
валидации. `stack` появляется только вне продакшена.

| Код                                   | Статус | Что значит                                             |
| ------------------------------------- | ------ | ------------------------------------------------------ |
| `VALIDATION_ERROR`                    | 400    | Проблемы по полям перечислены в `details`              |
| `INVALID_CREDENTIALS`                 | 401    | Неверный email или пароль                              |
| `TOKEN_INVALID`                       | 401    | Access-токен отсутствует или истёк                     |
| `REFRESH_INVALID` / `REFRESH_EXPIRED` | 401    | Refresh-токен непригоден                               |
| `REFRESH_REUSED`                      | 401    | Провёрнутый токен был переиспользован — семья отозвана |
| `ACCOUNT_DISABLED`                    | 403    | Аккаунт деактивирован                                  |
| `PREMIUM_REQUIRED`                    | 403    | Тайтлу нужен тариф Premium                             |
| `INSUFFICIENT_ROLE`                   | 403    | Отказ по RBAC                                          |
| `CSRF_TOKEN_INVALID`                  | 403    | Double-submit токен отсутствует или не совпал          |
| `NOT_FOUND` / `ROUTE_NOT_FOUND`       | 404    | Ресурс или маршрут                                     |
| `EMAIL_TAKEN`                         | 409    | Конфликт при регистрации                               |
| `RATE_LIMITED`                        | 429    | Ограничение частоты; см. `Retry-After`                 |
| `INTERNAL_ERROR`                      | 500    | Неожиданная ошибка; сопоставьте по `errorId`           |

### Постраничная выдача

Списочные эндпоинты принимают `page` (≥1) и `perPage` (≤60) и возвращают:

```json
{ "items": [], "meta": { "page": 1, "perPage": 24, "total": 50, "totalPages": 3, "hasNext": true } }
```

### Ограничения частоты

| Область                            | По умолчанию                                        |
| ---------------------------------- | --------------------------------------------------- |
| Глобально                          | `RATE_LIMIT_MAX` за `RATE_LIMIT_WINDOW` (300 / мин) |
| `/auth/*`                          | `AUTH_RATE_LIMIT_MAX` в минуту (10)                 |
| `/search/autocomplete`             | 120 / мин                                           |
| `/watch/:id/progress`              | 240 / мин (плеер отправляет сердцебиение)           |
| `/ads/events`, `/analytics/events` | 300 / мин                                           |
| `/health*`                         | без ограничений                                     |

Ключом ведра служит идентификатор пользователя, если он аутентифицирован, иначе
хеш IP.

---

## Состояние сервиса

| Метод | Путь            | Описание                                                                                |
| ----- | --------------- | --------------------------------------------------------------------------------------- |
| GET   | `/health`       | Живость. Всегда 200, пока процесс жив.                                                  |
| GET   | `/health/ready` | Готовность. 503, если Postgres не отвечает; состояние Redis сообщается, но не критично. |

---

## Аутентификация — `/auth`

| Метод | Путь                        | Доступ          | Описание                                                   |
| ----- | --------------------------- | --------------- | ---------------------------------------------------------- |
| POST  | `/auth/register`            | —               | Создать аккаунт. Требует `acceptTerms: true`.              |
| POST  | `/auth/login`               | —               | Войти.                                                     |
| POST  | `/auth/refresh`             | cookie или тело | Провернуть refresh-токен, выдать новый access-токен.       |
| POST  | `/auth/logout`              | cookie или тело | Отозвать этот refresh-токен.                               |
| POST  | `/auth/logout-all`          | bearer          | Отозвать все сессии аккаунта.                              |
| GET   | `/auth/me`                  | bearer          | Текущий пользователь.                                      |
| PATCH | `/auth/me`                  | bearer          | Изменить отображаемое имя.                                 |
| POST  | `/auth/change-password`     | bearer          | Смена пароля; отзывает все сессии.                         |
| POST  | `/auth/forgot-password`     | —               | Всегда 200 — никогда не раскрывает, существует ли аккаунт. |
| POST  | `/auth/reset-password`      | —               | Использовать токен сброса.                                 |
| POST  | `/auth/verify-email`        | —               | Использовать токен подтверждения.                          |
| POST  | `/auth/resend-verification` | bearer          | Переотправить письмо подтверждения (3 / 10 мин).           |

```http
POST /auth/register
{ "email": "a@b.co", "password": "Str0ngPassword!", "displayName": "Ann",
  "acceptTerms": true }

201
{ "user": { "id": "…", "email": "a@b.co", "role": "USER", "plan": "FREE",
            "isPremium": false, "emailVerified": false, "createdAt": "…" },
  "tokens": { "accessToken": "…", "refreshToken": "…", "expiresIn": 900 } }
```

Требования к паролю: не короче 10 символов, со строчной буквой, заглавной буквой
и цифрой. Хешируется Argon2id.

---

## Каталог

| Метод | Путь                        | Доступ      | Описание                                                  |
| ----- | --------------------------- | ----------- | --------------------------------------------------------- |
| GET   | `/home`                     | опционально | Все полки главной страницы одним запросом. `?genreRows=3` |
| GET   | `/movies`                   | опционально | Каталог с фильтрами и сортировкой                         |
| GET   | `/movies/:idOrSlug`         | опционально | Детали; заодно фиксирует просмотр                         |
| GET   | `/movies/:idOrSlug/related` | опционально | Похожие тайтлы. `?limit=12`                               |
| GET   | `/genres`                   | —           | Жанры со счётчиками опубликованных тайтлов                |
| GET   | `/search`                   | опционально | Полный поиск. `?q=&page=&perPage=&type=`                  |
| GET   | `/search/autocomplete`      | —           | Компактные подсказки. `?q=&limit=8`                       |

Параметры запроса `GET /movies`:

| Параметр             | Тип                                           | Примечания                       |
| -------------------- | --------------------------------------------- | -------------------------------- |
| `genre`              | слаги через запятую                           | `?genre=drama,sci-fi`            |
| `yearFrom`, `yearTo` | int                                           | 1888 … текущий+5                 |
| `ratingFrom`         | 0–10                                          |                                  |
| `language`           | код ISO                                       |                                  |
| `ageRating`          | `G`\|`PG`\|`PG13`\|`R`\|`NC17`                |                                  |
| `type`               | `MOVIE`\|`SERIES`                             |                                  |
| `sort`               | `popular`\|`newest`\|`rating`\|`alphabetical` | по умолчанию `popular`           |
| `q`                  | строка                                        | название / оригинальное название |

Возвращаются только тайтлы со статусом `PUBLISHED`. В аутентифицированных
запросах у каждого элемента дополнительно приходит `progress` — позиция
продолжения для этого зрителя.

---

## Воспроизведение — `/watch`

| Метод | Путь                       | Доступ      | Описание                                          |
| ----- | -------------------------- | ----------- | ------------------------------------------------- |
| GET   | `/watch/:movieId`          | опционально | Тикет воспроизведения. `?episodeId=` для сериалов |
| POST  | `/watch/:movieId/progress` | bearer      | Сердцебиение прогресса                            |

```json
{
  "playback": {
    "movieId": "…",
    "title": "…",
    "hlsUrl": "https://cdn…/master.m3u8?expires=…&md5=…",
    "fallbackUrl": null,
    "drm": null,
    "expiresAt": "2026-08-23T06:00:00.000Z",
    "subtitles": [{ "language": "en", "label": "English", "url": "…", "default": true }],
    "qualities": [{ "quality": "Q1080", "label": "1080p", "height": 1080, "locked": true }],
    "maxQuality": "Q720",
    "startPositionSeconds": 1195,
    "duration": 6000,
    "adBreaks": [{ "offsetSeconds": 0, "type": "PREROLL", "placementId": "…" }],
    "nextEpisode": null
  }
}
```

`drm` всегда `null`: StreamBox не реализует ни DRM, ни обход DRM. `hlsUrl`
короткоживущий и подписанный — относитесь к нему как к credential.

Тело прогресса: `{ progressSeconds, durationSeconds?, episodeId?, completed? }`.
Прохождение 95 % длительности автоматически помечает тайтл просмотренным.

---

## Библиотека

| Метод  | Путь                  | Доступ      | Описание                                                  |
| ------ | --------------------- | ----------- | --------------------------------------------------------- |
| GET    | `/history`            | bearer      | История просмотров. `?completed=true\|false`              |
| GET    | `/history/continue`   | bearer      | Полка «продолжить просмотр»                               |
| DELETE | `/history/:movieId`   | bearer      | Удалить одну запись                                       |
| DELETE | `/history`            | bearer      | Очистить всё                                              |
| GET    | `/favorites`          | bearer      | Сохранённые тайтлы                                        |
| GET    | `/favorites/ids`      | bearer      | Только идентификаторы (для дешёвого состояния интерфейса) |
| POST   | `/favorites/:movieId` | bearer      | Добавить (идемпотентно)                                   |
| DELETE | `/favorites/:movieId` | bearer      | Удалить                                                   |
| GET    | `/recommendations`    | опционально | `?limit=20`; для анонимных — популярное                   |

---

## Реклама — `/ads`

| Метод | Путь                   | Доступ      | Описание                                      |
| ----- | ---------------------- | ----------- | --------------------------------------------- |
| GET   | `/ads/:placement`      | опционально | Запросить креатив по слагу или идентификатору |
| POST  | `/ads/events`          | опционально | Одно событие или `{ events: [...] }` (≤25)    |
| GET   | `/ads/placements/list` | —           | Включённые места и действующая политика       |

```json
{ "ad": null, "reason": "premium" }
```

`reason` всегда одно из: `ok`, `premium`, `disabled`, `frequency_capped`,
`no_consent`, `no_fill`, `unknown_placement` — пустой слот всегда объяснён.

Типы событий: `AD_REQUEST`, `AD_LOADED`, `AD_IMPRESSION`, `AD_START`,
`AD_QUARTILE_25`, `AD_QUARTILE_50`, `AD_QUARTILE_75`, `AD_COMPLETE`, `AD_SKIP`,
`AD_CLICK`, `AD_ERROR`. `AD_REQUEST` и `AD_LOADED` фиксируются на сервере,
остальные приходят от плеера.

---

## Согласия — `/consent`

| Метод | Путь       | Доступ      | Описание                                                                  |
| ----- | ---------- | ----------- | ------------------------------------------------------------------------- |
| GET   | `/consent` | опционально | Текущее состояние, нужно ли согласие, версия политики                     |
| POST  | `/consent` | опционально | Зафиксировать `{ analytics, advertising }`; также выставляет `sb_consent` |

---

## Аналитика — `/analytics`

| Метод | Путь                | Доступ      | Описание                                   |
| ----- | ------------------- | ----------- | ------------------------------------------ |
| POST  | `/analytics/events` | опционально | Одно событие или `{ events: [...] }` (≤50) |

Типы: `page_view`, `movie_view`, `watch_start`, `watch_progress`,
`watch_complete`, `favorite_add`, `favorite_remove`, `search`, `ad_impression`,
`ad_click`, `subscription_start`. Значения в `props` должны быть примитивами
(строка, число, булево, null) — объекты отклоняются, чтобы персональные данные
не могли проехать вместе с событием.

Без согласия на аналитику событие всё равно учитывается, но все поля, связанные
с посетителем, вырезаются.

---

## Подписка — `/subscription`

| Метод | Путь                     | Доступ  | Описание                                       |
| ----- | ------------------------ | ------- | ---------------------------------------------- |
| GET   | `/subscription/plans`    | —       | Каталог тарифов                                |
| GET   | `/subscription`          | bearer  | Текущая подписка и тарифы                      |
| POST  | `/subscription/checkout` | bearer  | `{ plan, interval, successUrl?, cancelUrl? }`  |
| POST  | `/subscription/activate` | bearer  | `{ sessionId }` — подтвердить и включить тариф |
| POST  | `/subscription/cancel`   | bearer  | Отменить в конце периода                       |
| POST  | `/subscription/webhook`  | подпись | Вебхук провайдера (проверяется сырое тело)     |

Права доступа несёт access-токен, поэтому после активации клиент должен
обновить токен (или войти заново). При этом API всё равно перечитывает
авторитетный тариф каждые 30 с, так что истечение вступает в силу быстро.

---

## Админские маршруты — `/admin`

Всем маршрутам нужен `Authorization` и роль не ниже **MODERATOR**. Разрушающие
маршруты и администрирование пользователей требуют **ADMIN**. Каждое изменение
пишет запись в аудит.

| Метод        | Путь                                | Роль      | Описание                                                  |
| ------------ | ----------------------------------- | --------- | --------------------------------------------------------- |
| GET          | `/admin/dashboard`                  | MODERATOR | Метрики платформы и рекламы. `?days=14`                   |
| GET          | `/admin/ad-stats`                   | MODERATOR | Воронка по местам. `?days=30&placementId=`                |
| GET          | `/admin/audit`                      | ADMIN     | Журнал аудита                                             |
| GET          | `/admin/movies`                     | MODERATOR | Список. `?q=&status=&type=&sort=`                         |
| GET          | `/admin/movies/:id`                 | MODERATOR | Полная запись с вариантами качества и сезонами            |
| POST         | `/admin/movies`                     | MODERATOR | Создать                                                   |
| PATCH        | `/admin/movies/:id`                 | MODERATOR | Обновить (слаг никогда не перезаписывается автоматически) |
| POST         | `/admin/movies/:id/publish`         | MODERATOR | `{ publish: boolean }`                                    |
| DELETE       | `/admin/movies/:id`                 | ADMIN     | Удалить                                                   |
| GET/POST     | `/admin/movies/:id/videos`          | MODERATOR | Список / добавить вариант качества                        |
| PATCH/DELETE | `/admin/movies/:id/videos/:videoId` | MODERATOR | Обновить / удалить                                        |
| GET/POST     | `/admin/genres`                     | MODERATOR | Список / создать                                          |
| PATCH        | `/admin/genres/:id`                 | MODERATOR | Обновить                                                  |
| DELETE       | `/admin/genres/:id`                 | ADMIN     | Удалить                                                   |
| GET          | `/admin/placements`                 | MODERATOR | Места, действующая политика, провайдеры                   |
| POST         | `/admin/placements`                 | MODERATOR | Создать                                                   |
| PATCH        | `/admin/placements/:id`             | MODERATOR | Обновить (провайдер, включение, config)                   |
| DELETE       | `/admin/placements/:id`             | ADMIN     | Удалить                                                   |
| GET          | `/admin/users`                      | ADMIN     | Список. `?q=&role=&plan=`                                 |
| GET          | `/admin/users/:id`                  | ADMIN     | Детали с последними подписками                            |
| PATCH        | `/admin/users/:id`                  | ADMIN     | Роль, флаг активности, отображаемое имя                   |
| POST         | `/admin/uploads/:kind`              | MODERATOR | `poster`\|`backdrop`\|`thumbnail`, multipart              |

Предохранители, обеспечиваемые на сервере: никто не может выдать роль выше
собственной, изменять аккаунт админского уровня может только SUPER_ADMIN, и
никто не может деактивировать себя. Смена роли или деактивация немедленно
отзывает сессии этого аккаунта.

---

## Генерируемые ассеты — `/placeholder`

| Метод | Путь                                  | Описание                        |
| ----- | ------------------------------------- | ------------------------------- |
| GET   | `/placeholder/poster.svg?t=&s=`       | Детерминированная обложка       |
| GET   | `/placeholder/backdrop.svg?t=`        | Детерминированный фон           |
| GET   | `/placeholder/subtitles.vtt?t=&lang=` | Демонстрационная дорожка WebVTT |

Используются для того, чтобы демо-каталог не тянул за собой сторонние
изображения. Также удобны как запасной вариант для реального каталога, где часть
изображений отсутствует.
