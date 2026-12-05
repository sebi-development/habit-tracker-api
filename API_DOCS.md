# Habit Tracker API Documentation

## Base URL
```
http://localhost:3000/api
```

## Authentication
Most endpoints require authentication via JWT token in the Authorization header:
```
Authorization: Bearer <your-jwt-token>
```

## Endpoints

### Authentication

#### Register New User
```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "username": "johndoe",
  "password": "securePassword123!",
  "firstName": "John",
  "lastName": "Doe",
  "timezone": "Europe/Bratislava"
}
```

`password` needs at least 8 characters, an uppercase letter and a symbol (at most 72 bytes; letters such as `ž` count as 2). Each missing rule is reported separately in `details`.

`timezone` is required: an IANA name such as `Europe/Bratislava` or `UTC`. The case is corrected (`europe/bratislava` is saved as `Europe/Bratislava`); an unknown name is a 400. `firstName` and `lastName` are optional.

**Response (201 Created):**
```json
{
  "status": "success",
  "message": "Registration successful",
  "user": {
    "id": "uuid-here",
    "email": "user@example.com",
    "username": "johndoe",
    "firstName": "John",
    "lastName": "Doe",
    "timezone": "Europe/Bratislava",
    "createdAt": "2024-01-01T00:00:00Z"
  },
  "token": "jwt-token-here"
}
```

#### Login
```http
POST /auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "securePassword123"
}
```

**Response (200 OK):**
```json
{
  "message": "Login successful",
  "token": "jwt-token-here",
  "user": {
    "id": "uuid-here",
    "email": "user@example.com",
    "username": "johndoe"
  }
}
```

### Habits

#### Get All User Habits
```http
GET /habits?frequency=weekly&isActive=true&sort=name&order=asc&limit=20
Authorization: Bearer <token>
```

All query parameters are optional:

| Parameter | Values | Default | Description |
| --- | --- | --- | --- |
| `frequency` | `daily`, `weekly`, `monthly` | | Only habits with this frequency |
| `isActive` | `true`, `false` | | Only active or only inactive habits |
| `tagId` | tag id (UUID) | | Only habits with this tag; they still return all of their tags |
| `sort` | `createdAt`, `name` | `createdAt` | What to sort by |
| `order` | `asc`, `desc` | `desc` | Sort direction (ties are broken by id) |
| `limit` | 1 to 100 | `20` | Habits per page |
| `cursor` | habit id (UUID) | | Continue after this habit |

An invalid value returns `400` (`Invalid query params`). A `cursor` that is not one of your habits returns `400 Invalid cursor`, the same for unknown, deleted and other users' habits.

**Response (200 OK):**
```json
{
  "habits": [
    {
      "id": "uuid-here",
      "userId": "user-uuid",
      "name": "Exercise",
      "description": "Daily workout routine",
      "frequency": "daily",
      "targetCount": 1,
      "isActive": true,
      "createdAt": "2024-01-01T00:00:00Z",
      "updatedAt": "2024-01-01T00:00:00Z",
      "tags": []
    }
  ],
  "pagination": {
    "limit": 20,
    "hasMore": true,
    "nextCursor": "id-of-the-last-habit-on-this-page"
  }
}
```

To get the next page, repeat the request with `cursor=<nextCursor>`. Stop when `hasMore` is `false` (`nextCursor` is then `null`).

#### Create New Habit
```http
POST /habits
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Read for 30 minutes",
  "description": "Daily reading habit",
  "frequency": "daily",
  "targetCount": 1
}
```

`frequency` is required and must be exactly `daily`, `weekly` or `monthly` (lowercase). Any other value, including `"Daily"`, returns `400`.

`tagIds` is optional. Every id must be one of **your** tags (see Tags below). An id that doesn't exist, was deleted or belongs to someone else returns `400 One or more tags do not exist`, the same for all three cases.

**Response (201 Created):**
```json
{
  "message": "Habit created successfully",
  "habit": {
    "id": "uuid-here",
    "userId": "user-uuid",
    "name": "Read for 30 minutes",
    "description": "Daily reading habit",
    "frequency": "daily",
    "targetCount": 1,
    "isActive": true,
    "createdAt": "2024-01-01T00:00:00Z",
    "updatedAt": "2024-01-01T00:00:00Z"
  }
}
```

#### Update Habit
```http
PUT /habits/:id
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Read for 45 minutes",
  "description": "Extended reading time"
}
```

**Response (200 OK):**
```json
{
  "message": "Habit updated successfully",
  "habit": {
    "id": "uuid-here",
    "name": "Read for 45 minutes",
    "description": "Extended reading time",
    "frequency": "daily",
    "targetCount": 1,
    "isActive": true,
    "updatedAt": "2024-01-02T00:00:00Z"
  }
}
```

#### Delete Habit
```http
DELETE /habits/:id
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "message": "Habit deleted successfully"
}
```

### Tags

Tags belong to the user who created them. Names are unique per user (case-sensitive), so two users can each have a tag called "Health". You can only see and change your own tags.

#### Create Tag
```http
POST /tags
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Health",
  "color": "#00ff99"
}
```

`name` is required (1 to 50 characters). `color` is optional, must look like `#rrggbb`, and defaults to `#6b7280`.

**Response (201 Created):**
```json
{
  "message": "Tag created",
  "tag": {
    "id": "uuid-here",
    "name": "Health",
    "color": "#00ff99",
    "userId": "user-uuid",
    "createdAt": "2024-01-01T00:00:00Z",
    "updatedAt": "2024-01-01T00:00:00Z"
  }
}
```

A name you already use returns `409 Tag name already in use`.

#### List My Tags
```http
GET /tags
Authorization: Bearer <token>
```

**Response (200 OK):** `{ "tags": [ ... ] }`, sorted by name from A to Z.

#### Update Tag
```http
PATCH /tags/:id
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Fitness"
}
```

Send `name`, `color` or both; at least one is required. **Response (200 OK):** `{ "message": "Tag updated", "tag": { ... } }`. A tag that doesn't exist or isn't yours returns `404`; a name you already use returns `409`.

#### Delete Tag
```http
DELETE /tags/:id
Authorization: Bearer <token>
```

**Response: 204 No Content.** Your habits are not deleted, they just lose this tag. A tag that doesn't exist or isn't yours returns `404`.

### Habit Completion

#### Complete Habit (Action Endpoint)
```http
POST /habits/:id/complete
Authorization: Bearer <token>
Content-Type: application/json

{
  "note": "Felt great",
  "completionDate": "2026-01-15T12:00:00.000Z"
}
```

The body is optional. Without it the completion is recorded as done just now. `note` is at most 500 characters, and `completionDate` lets you log an earlier day but can't be in the future (`400`).

**Response (201 Created):**
```json
{
  "message": "Habit completed",
  "entry": {
    "id": "uuid-here",
    "habitId": "habit-uuid",
    "completionDate": "2026-01-15T12:00:00.000Z",
    "note": "Felt great",
    "createdAt": "2026-01-15T12:00:00.000Z"
  }
}
```

A habit can be completed at most `targetCount` times per period (a day, a Monday-to-Sunday week or a calendar month, in your timezone). Once the target is reached, another completion in that period returns `409 The target for this period is already reached`. This also holds for requests sent at the same time, such as a double click.

#### List Completions
```http
GET /habits/:id/entries?from=2026-11-01&to=2026-12-01&limit=30
Authorization: Bearer <token>
```

All query parameters are optional:

| Parameter | Values | Default | Description |
| --- | --- | --- | --- |
| `from` | a date or timestamp | | Only completions on or after this point (**inclusive**) |
| `to` | a date or timestamp | | Only completions before this point (**exclusive**) |
| `limit` | 1 to 100 | `30` | Maximum number of completions |

A plain date such as `2026-11-01` means midnight **in your timezone** (the one on your profile). A timestamp is used exactly as sent; it needs seconds and an offset, such as `2026-11-01T00:00:00Z` or `2026-11-01T00:00:00+01:00`. In a URL, write the `+` as `%2B`.

The range is half-open, so `from=2026-11-01&to=2026-12-01` is exactly November: a completion at midnight on December 1st is not included, and the next month's range starts right where this one ends. A `from` that is after `to`, or a value that isn't a valid date or timestamp, returns `400`.

**Response (200 OK):**
```json
{
  "entries": [
    {
      "id": "uuid-here",
      "habitId": "habit-uuid",
      "completionDate": "2026-11-30T12:00:00.000Z",
      "note": null,
      "createdAt": "2026-11-30T12:00:00.000Z"
    }
  ]
}
```

Newest first. A habit that doesn't exist or isn't yours returns `404 Habit not found`.

#### Edit a Completion
```http
PATCH /habits/:id/entries/:entryId
Authorization: Bearer <token>
Content-Type: application/json

{
  "note": "Ran 5 km",
  "completionDate": "2026-11-14T18:00:00.000Z"
}
```

Send at least one of the two fields; the other stays as it is. `note` is trimmed and can't be empty or `null` (1 to 500 characters). `completionDate` can't be in the future, and moving an entry into a period that has already reached its target returns `409`.

**Response (200 OK):** `{ "entry": { ... } }`, the whole updated entry. If the entry doesn't exist, isn't yours, or belongs to a different habit than the one in the URL, the answer is `404 Entry not found`.

#### Delete a Completion
```http
DELETE /habits/:id/entries/:entryId
Authorization: Bearer <token>
```

**Response: 204 No Content.** The habit and its other completions are untouched. If the entry doesn't exist, isn't yours, or belongs to a different habit than the one in the URL, the answer is the same `404 Entry not found`.

### Habit Statistics

#### Get Habit Stats
```http
GET /habits/:id/stats
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "stats": {
    "currentStreak": 7,
    "longestStreak": 21,
    "completionsThisPeriod": 1,
    "totalCompletions": 45,
    "lastCompletedAt": "2026-11-18T12:00:00.000Z"
  }
}
```

- A **period** is a day, a Monday-to-Sunday week or a calendar month, depending on the habit's `frequency`. It follows the timezone on your profile.
- A period is **done** when it has at least `targetCount` completions. A **streak** is a run of done periods in a row.
- The current period doesn't break a streak while it isn't done yet.
- Changing your timezone or the habit's `frequency` or `targetCount` recalculates the whole history.
- `lastCompletedAt` is `null` if there are no completions. A habit that doesn't exist or isn't yours returns `404 Habit not found`.

### User Management

#### Get User Profile
```http
GET /users/:id
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "user": {
    "id": "uuid-here",
    "email": "user@example.com",
    "username": "johndoe",
    "firstName": "John",
    "lastName": "Doe",
    "timezone": "Europe/Bratislava",
    "createdAt": "2024-01-01T00:00:00Z",
    "updatedAt": "2024-01-01T00:00:00Z"
  }
}
```

For your own id you get the full profile above. For anyone else's you get only `id`, `username` and `createdAt`.

#### Update User Profile
```http
PUT /users/:id
Authorization: Bearer <token>
Content-Type: application/json

{
  "firstName": "Jane",
  "lastName": "Smith",
  "timezone": "America/Los_Angeles"
}
```

Every field is optional, but send at least one. You can only update your own profile (403 otherwise).

**Response (200 OK):**
```json
{
  "message": "Profile updated",
  "user": {
    "id": "uuid-here",
    "email": "user@example.com",
    "username": "johndoe",
    "firstName": "Jane",
    "lastName": "Smith",
    "timezone": "America/Los_Angeles"
  }
}
```

#### Delete Account
```http
DELETE /users/:id
Authorization: Bearer <token>
Content-Type: application/json

{
  "currentPassword": "MyPassword123!"
}
```

**Response: 204 No Content.** Deletes the account together with all its habits, completions and tags; this cannot be undone. A wrong `currentPassword` returns `400 Current password is incorrect`, someone else's id returns `403`. Tokens issued before the deletion get `404 User not found` from this route.

#### Change Password
```http
PUT /auth/password
Authorization: Bearer <token>
Content-Type: application/json

{
  "currentPassword": "OldPassword123!",
  "newPassword": "NewPassword456!"
}
```

**Response: 204 No Content.** `newPassword` follows the same rules as at registration and must differ from the current one. A wrong `currentPassword` returns `400 Current password is incorrect`. Tokens issued before the change stay valid until they expire. This route shares the stricter rate limit of the other `/auth` routes.

## Error Responses

### 400 Bad Request
```json
{
  "error": "Validation failed",
  "details": [
    {
      "field": "email",
      "message": "Invalid email format"
    }
  ]
}
```

### 401 Unauthorized
```json
{
  "error": "Authentication required",
  "message": "Please provide a valid token"
}
```

### 404 Not Found
```json
{
  "error": "Habit not found"
}
```

### 409 Conflict
```json
{
  "error": "Email already registered"
}
```

### 500 Internal Server Error
```json
{
  "error": "Internal server error",
  "message": "Something went wrong"
}
```

## Testing with cURL

### Register a new user
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "username": "testuser",
    "password": "Test123!",
    "firstName": "Test",
    "lastName": "User",
    "timezone": "Europe/Bratislava"
  }'
```

### Login
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test123!"
  }'
```

### Create a habit (replace TOKEN with actual token)
```bash
curl -X POST http://localhost:3000/api/habits \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Drink Water",
    "description": "Stay hydrated",
    "frequency": "daily",
    "targetCount": 8
  }'
```

### Complete a habit
```bash
curl -X POST http://localhost:3000/api/habits/HABIT_ID/complete \
  -H "Authorization: Bearer TOKEN"
```

### Get habit statistics
```bash
curl -X GET http://localhost:3000/api/habits/HABIT_ID/stats \
  -H "Authorization: Bearer TOKEN"
```

## Rate Limiting

The API implements rate limiting to prevent abuse:
- Authentication endpoints: 5 requests per minute
- Other endpoints: 100 requests per minute per user

## Pagination

List endpoints use one of two styles:

- **`GET /habits`: cursor based.** `limit` (default 20, max 100) and `cursor`. The response contains `pagination.nextCursor` and `pagination.hasMore`. Pages stay consistent when habits are added or removed between requests.
- **`GET /users`: offset based.** `limit` (default 20, max 100) and `offset` (default 0). The response contains `pagination.total`.

Example:
```http
GET /habits?limit=20&cursor=<nextCursor from the previous page>
GET /users?limit=20&offset=40
```

## Webhook Events (Future Enhancement)

The API can be extended to support webhooks for the following events:
- `habit.created` - When a new habit is created
- `habit.completed` - When a habit is marked as complete
- `streak.milestone` - When a user reaches a streak milestone (7, 30, 100 days)
- `habit.deleted` - When a habit is deleted

## SDK Examples

### JavaScript/TypeScript
```typescript
class HabitTrackerAPI {
  private baseURL = 'http://localhost:3000/api';
  private token: string | null = null;

  async login(email: string, password: string) {
    const response = await fetch(`${this.baseURL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    this.token = data.token;
    return data;
  }

  async getHabits() {
    const response = await fetch(`${this.baseURL}/habits`, {
      headers: { 'Authorization': `Bearer ${this.token}` }
    });
    return response.json();
  }

  async completeHabit(habitId: string) {
    const response = await fetch(`${this.baseURL}/habits/${habitId}/complete`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.token}` }
    });
    return response.json();
  }

  async getHabitStats(habitId: string) {
    const response = await fetch(`${this.baseURL}/habits/${habitId}/stats`, {
      headers: { 'Authorization': `Bearer ${this.token}` }
    });
    return response.json();
  }
}

// Usage
const api = new HabitTrackerAPI();
await api.login('user@example.com', 'password');
const habits = await api.getHabits();
const stats = await api.getHabitStats(habits.habits[0].id);
```