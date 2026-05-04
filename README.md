# Providence Impersonation - Chrome Extension

Chrome extension for quick user switching (impersonation) on the Providence Solutions portal.

## Installation

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in the top right corner)
3. Click **Load unpacked**
4. Select the `providence/extension` folder
5. The extension will appear with a blue icon in the extensions bar

## Usage

### Add a User

1. Click the extension icon
2. Click **Add User**
3. Fill in the fields:
   - **Name**: Descriptive name (e.g., "John Doe - Admin")
   - **Username / Email**: User's email in Providence
   - **Password**: User's password or GUID
   - **Portal URL**: Portal URL (defaults to staging)
4. Click **Save**
   - User is saved and automatically logs in to obtain the JWT

### Switch User

1. Click the extension icon
2. In the user list, click **Switch** next to the desired user
3. The active tab will redirect to the portal with the new user's session
4. A green indicator shows which user is active

### Edit / Delete Users

- **Edit**: Click the pencil icon next to the user
- **Delete**: Click the trash icon (confirmation required)

## Architecture

### Authentication Flow

```
1. Extension makes direct POST to /api/Auth/Token
2. API returns { access_token: "JWT" }
3. Token is saved in chrome.storage.local
4. declarativeNetRequest injects Authorization header in API requests
5. Content script injects token into portal's localStorage
6. Portal reloads and Angular reads token from localStorage
```

### Endpoints

- **API Base**: `https://providence-tenant-spons-staging-esgccthg3d7fgdw.centralus-01.azurewebsites.net`
- **Login**: `POST /api/Auth/Token` with `{ user, password }`
- **Portal**: `https://staging.providencesolutions.io`

### Files

| File | Description |
|------|-------------|
| `manifest.json` | Extension configuration (Manifest V3) |
| `background.js` | Service worker: login, storage, header injection |
| `popup.html` | Popup interface |
| `popup.css` | Popup styles (dark theme) |
| `popup.js` | Popup logic (CRUD users, switch) |
| `content.js` | Content script: injects token into localStorage |

## Permissions

| Permission | Usage |
|------------|-------|
| `storage` | Save users and tokens |
| `declarativeNetRequest` | Inject Authorization header in API requests |
| `activeTab` | Access the active tab |
| `scripting` | Inject token into portal's localStorage |
| `tabs` | Navigate and reload the portal |

## Security Notes

- Tokens are stored locally in `chrome.storage.local`
- No data is sent to external servers
- Each token has expiration per API configuration
- To refresh an expired token, delete and re-add the user
