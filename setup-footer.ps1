if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}
function Swap($code, $old, $new) {
    if (-not $code.Contains($old)) { Write-Warning "Not found: $old" }
    $code.Replace($old, $new)
}

# ---------- backend ----------
$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/footer")) {
    $routes += @'

Route::post('v1/footer', function (\Illuminate\Http\Request $r) {
    abort_unless($r->user()->hasRole('admin'), 403);
    $data = $r->validate([
        'text' => 'nullable|string|max:300',
        'enabled' => 'required|boolean',
        'speed' => 'required|in:slow,normal,fast',
    ]);
    $db = fn () => \Illuminate\Support\Facades\DB::table('settings');
    $old = $db()->whereIn('key', ['footer_text', 'footer_enabled', 'footer_speed'])->pluck('value', 'key')->all();
    $values = [
        'footer_text' => (string) ($data['text'] ?? ''),
        'footer_enabled' => $data['enabled'] ? '1' : '0',
        'footer_speed' => $data['speed'],
    ];
    foreach ($values as $key => $value) {
        $db()->updateOrInsert(['key' => $key], ['value' => $value]);
    }
    \App\Models\AuditLog::record('footer_updated', $r->user()->id, null, $old, $values);
    return ['message' => 'Saved'];
})->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class]);
'@
    Save-File "backend/routes/api.php" $routes
}

Save-File "backend/tests/Feature/FooterTest.php" @'
<?php

namespace Tests\Feature;

use Tests\ApiTestCase;

class FooterTest extends ApiTestCase
{
    public function test_only_admin_changes_the_footer_and_values_are_validated(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician'));
        $valid = ['text' => 'Welcome to IT Office', 'enabled' => true, 'speed' => 'normal'];

        $this->using($tech)->postJson('/api/v1/footer', $valid)->assertForbidden();
        $this->using($admin)->postJson('/api/v1/footer', ['speed' => 'warp'] + $valid)->assertUnprocessable();
        $this->using($admin)->postJson('/api/v1/footer', ['text' => str_repeat('a', 301)] + $valid)->assertUnprocessable();
        $this->using($admin)->postJson('/api/v1/footer', $valid)->assertOk();

        $this->getJson('/api/v1/branding')
            ->assertJsonPath('footer_text', 'Welcome to IT Office')
            ->assertJsonPath('footer_enabled', '1')
            ->assertJsonPath('footer_speed', 'normal');
        $this->assertDatabaseHas('audit_logs', ['action' => 'footer_updated']);
    }

    public function test_footer_can_be_turned_off_and_emptied(): void
    {
        $admin = $this->token($this->makeUser('admin'));

        $this->using($admin)->postJson('/api/v1/footer', ['text' => '', 'enabled' => false, 'speed' => 'fast'])->assertOk();

        $this->getJson('/api/v1/branding')
            ->assertJsonPath('footer_text', '')
            ->assertJsonPath('footer_enabled', '0')
            ->assertJsonPath('footer_speed', 'fast');
    }
}
'@

# ---------- styles ----------
$cssPath = Join-Path (Get-Location).Path "web/src/shared/theme/layout.css"
if (-not ([IO.File]::ReadAllText($cssPath)).Contains(".app-footer")) {
    $add = @'

/* running footer */
.app-footer { position: sticky; bottom: 0; z-index: 1010; margin-top: auto; color: #fff; border-top: 1px solid rgba(255, 255, 255, .2);
  background: linear-gradient(90deg, color-mix(in srgb, var(--brand) 85%, #000), color-mix(in srgb, var(--brand) 55%, #4c1d95)); }
.marquee { overflow: hidden; white-space: nowrap; padding: .45rem 0; }
.marquee-track { display: inline-flex; width: max-content; animation: marqueeMove var(--dur, 30s) linear infinite; }
.marquee:hover .marquee-track { animation-play-state: paused; }
.marquee-item { min-width: 100vw; padding-right: 4rem; }
@keyframes marqueeMove { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@media (prefers-reduced-motion: reduce) {
  .marquee-track { animation: none; }
  .marquee { overflow-x: auto; }
  .marquee-item { min-width: 0; }
  .marquee-item + .marquee-item { display: none; }
}
@media print { .app-footer { display: none !important; } }
'@
    [IO.File]::AppendAllText($cssPath, $add, (New-Object Text.UTF8Encoding $false))
    Write-Host "Appended footer CSS"
}

# ---------- components ----------
Save-File "web/src/shared/components/Footer.jsx" @'
import { useEffect, useRef, useState } from 'react'
import { branding } from '../theme/branding'

const PIXELS_PER_SECOND = { slow: 45, normal: 80, fast: 130 }

export default function Footer() {
  const [b, setB] = useState({ ...branding })
  const [seconds, setSeconds] = useState(30)
  const first = useRef(null)

  useEffect(() => {
    const update = () => setB({ ...branding })
    window.addEventListener('branding', update)
    update()
    return () => window.removeEventListener('branding', update)
  }, [])

  const text = (b.footer_text || '').trim()
  const visible = b.footer_enabled !== '0' && text !== ''

  useEffect(() => {
    const measure = () => {
      if (first.current) setSeconds(Math.max(8, first.current.offsetWidth / (PIXELS_PER_SECOND[b.footer_speed] || PIXELS_PER_SECOND.normal)))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [text, b.footer_speed, visible])

  if (!visible) return null

  return (
    <footer className="app-footer" role="contentinfo">
      <div className="marquee" title={text}>
        <div className="marquee-track" style={{ '--dur': `${seconds}s` }}>
          <span className="marquee-item" ref={first}>{text}</span>
          <span className="marquee-item" aria-hidden="true">{text}</span>
        </div>
      </div>
    </footer>
  )
}
'@

Save-File "web/src/features/settings/FooterForm.jsx" @'
import { useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { branding, loadBranding } from '../../shared/theme/branding'

const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]

export default function FooterForm() {
  const [text, setText] = useState(branding.footer_text || '')
  const [enabled, setEnabled] = useState(branding.footer_enabled !== '0')
  const [speed, setSpeed] = useState(branding.footer_speed || 'normal')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      await api('/footer', { method: 'POST', body: JSON.stringify({ text, enabled, speed }) })
      await loadBranding()
      setMessage(tr('Footer saved'))
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4" style={{ maxWidth: 520 }}>
      <h5>{tr('Footer')}</h5>
      {message && <div className="alert alert-info">{message}</div>}
      <label className="form-check mb-2">
        <input className="form-check-input" type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
        <span className="form-check-label">{tr('Show footer')}</span>
      </label>
      <label className="d-block mb-1">{tr('Footer text')}</label>
      <textarea className="form-control" rows="3" maxLength="300" value={text} onChange={e => setText(e.target.value)} />
      <div className="d-flex justify-content-between small text-muted mb-3">
        <span>{tr('Leave empty to hide the footer')}</span><span>{text.length}/300</span>
      </div>
      <label className="d-block mb-3">{tr('Scroll speed')}
        <select className="form-select" value={speed} onChange={e => setSpeed(e.target.value)}>
          {SPEEDS.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
        </select>
      </label>
      <button className="btn btn-primary" disabled={busy}>{tr('Save footer')}</button>
    </form>
  )
}
'@

# ---------- wire into the app ----------
$p = "web/src/shared/modules.jsx"
$c = Read-File $p
if (-not $c.Contains("FooterForm")) {
    $c = Swap $c "{p.user.is_admin && <BrandingForm />}" "{p.user.is_admin && <><BrandingForm /><FooterForm /></>}"
    Save-File $p "import FooterForm from '../features/settings/FooterForm'`r`n$c"
}

$p = "web/src/App.jsx"
$c = Read-File $p
if (-not $c.Contains("<Footer />")) {
    $c = Swap $c "</main>" "</main>`r`n        <Footer />"
    Save-File $p "import Footer from './shared/components/Footer'`r`n$c"
}