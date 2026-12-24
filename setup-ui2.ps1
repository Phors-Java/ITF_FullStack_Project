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

Save-File "backend/database/migrations/2030_01_16_000000_create_report_defaults_table.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Kept apart from the "settings" table, because GET /branding publishes every row of that table.
        Schema::create('report_defaults', function (Blueprint $t) {
            $t->string('unit', 20)->primary();
            $t->string('manager_name', 150)->nullable();
            $t->string('phone', 30)->nullable();
            $t->string('signer_title', 150)->nullable();
            $t->string('signer_name', 150)->nullable();
            $t->timestamp('updated_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('report_defaults');
    }
};
'@
Save-File "backend/app/Modules/Settings/Controllers/SettingsController.php" @'
<?php

namespace App\Modules\Settings\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

class SettingsController extends Controller
{
    private const UNITS = ['it_office', 'it_faculty'];
    private const DEFAULT_KEYS = ['manager_name', 'phone', 'signer_title', 'signer_name'];
    private const BRANDING_KEYS = ['name', 'color', 'khmer_font', 'latin_font', 'gradient', 'logo'];

    private function admin(Request $r): void
    {
        abort_unless($r->user()->hasRole('admin'), 403);
    }

    private function currentTokenId(Request $r): ?int
    {
        $id = data_get($r->user()->currentAccessToken(), 'id');

        return $id === null ? null : (int) $id;
    }

    /** The signed-in devices of the current user, and the last sign-ins recorded in the audit log. */
    public function sessions(Request $request)
    {
        $user = $request->user();
        $current = $this->currentTokenId($request);

        $tokens = $user->tokens()->orderByDesc('last_used_at')->orderByDesc('id')
            ->get(['id', 'last_used_at', 'created_at', 'expires_at'])
            ->map(fn ($t) => [
                'id' => $t->id,
                'last_used_at' => $t->last_used_at,
                'created_at' => $t->created_at,
                'expires_at' => $t->expires_at,
                'current' => $t->id === $current,
            ])->values();

        $logins = DB::table('audit_logs')->where('user_id', $user->id)->where('action', 'login')
            ->orderByDesc('id')->limit(10)->get(['created_at', 'ip', 'user_agent']);

        return ['tokens' => $tokens, 'logins' => $logins];
    }

    public function revoke(Request $request, int $id)
    {
        $token = $request->user()->tokens()->where('id', $id)->first() ?? abort(404);
        abort_if($token->id === $this->currentTokenId($request), 422, 'Use Sign out for this device');
        $token->delete();
        AuditLog::record('session_revoked', $request->user()->id, null, null, ['token_id' => $id]);

        return ['message' => 'Revoked'];
    }

    public function revokeOthers(Request $request)
    {
        $current = $this->currentTokenId($request);
        $count = $request->user()->tokens()->when($current, fn ($q) => $q->where('id', '!=', $current))->delete();
        AuditLog::record('sessions_revoked_others', $request->user()->id, null, null, ['count' => $count]);

        return ['revoked' => $count];
    }

    public function reportDefaults(Request $request)
    {
        abort_unless($request->user()->hasPermission('monthly.view'), 403);
        $rows = DB::table('report_defaults')->get()->keyBy('unit');
        $out = [];
        foreach (self::UNITS as $unit) {
            $out[$unit] = isset($rows[$unit]) ? Arr::only((array) $rows[$unit], self::DEFAULT_KEYS) : new \stdClass();
        }

        return $out;
    }

    public function saveDefaults(Request $request, string $unit)
    {
        $this->admin($request);
        abort_unless(in_array($unit, self::UNITS, true), 404);
        $data = $request->validate([
            'manager_name' => 'nullable|string|max:150',
            'phone' => 'nullable|string|max:30',
            'signer_title' => 'nullable|string|max:150',
            'signer_name' => 'nullable|string|max:150',
        ]);
        $row = [];
        foreach (self::DEFAULT_KEYS as $key) {
            $row[$key] = $data[$key] ?? null;
        }
        $old = DB::table('report_defaults')->where('unit', $unit)->first();
        DB::table('report_defaults')->updateOrInsert(['unit' => $unit], $row + ['updated_at' => now()]);
        AuditLog::record('report_defaults_updated', $request->user()->id, null, $old ? Arr::only((array) $old, self::DEFAULT_KEYS) : null, ['unit' => $unit] + $row);

        return $row;
    }

    public function system(Request $request)
    {
        $this->admin($request);
        try {
            DB::select('select 1');
            $database = true;
        } catch (\Throwable $e) {
            $database = false;
        }
        $free = @disk_free_space(base_path());

        return [
            'app' => config('app.name'),
            'environment' => config('app.env'),
            'debug' => (bool) config('app.debug'),
            'laravel' => app()->version(),
            'php' => PHP_VERSION,
            'database' => $database,
            'timezone' => config('app.timezone'),
            'server_time' => now('Asia/Phnom_Penh')->toIso8601String(),
            'disk_free_mb' => $free === false ? null : (int) round($free / 1048576),
        ];
    }

    public function resetBranding(Request $request)
    {
        $this->admin($request);
        $old = DB::table('settings')->whereIn('key', self::BRANDING_KEYS)->pluck('value', 'key')->except('logo')->all();
        DB::table('settings')->whereIn('key', self::BRANDING_KEYS)->delete();
        AuditLog::record('branding_reset', $request->user()->id, null, $old, null);

        return ['message' => 'Reset'];
    }

    public function removeLogo(Request $request)
    {
        $this->admin($request);
        DB::table('settings')->where('key', 'logo')->delete();
        AuditLog::record('logo_removed', $request->user()->id);

        return ['message' => 'Removed'];
    }
}
'@
Save-File "backend/tests/Feature/SettingsTest.php" @'
<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

class SettingsTest extends ApiTestCase
{
    private const API = '/api/v1';

    public function test_sessions_show_only_own_devices_and_one_can_be_signed_out(): void
    {
        $user = $this->makeUser('viewer');
        $other = $this->makeUser('technician');
        $phone = $this->token($user);
        $laptop = $this->token($user);
        $this->token($other);

        $tokens = $this->using($phone)->getJson(self::API . '/sessions')->assertOk()->json('tokens');
        $this->assertCount(2, $tokens);
        $this->assertCount(1, array_filter($tokens, fn ($t) => $t['current']));
        $laptopId = array_values(array_filter($tokens, fn ($t) => ! $t['current']))[0]['id'];
        $currentId = array_values(array_filter($tokens, fn ($t) => $t['current']))[0]['id'];

        $this->using($phone)->deleteJson(self::API . '/sessions/' . $other->tokens()->first()->id)->assertNotFound();
        $this->using($phone)->deleteJson(self::API . "/sessions/$currentId")->assertUnprocessable();
        $this->using($phone)->deleteJson(self::API . "/sessions/$laptopId")->assertOk();

        $this->using($laptop)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->using($phone)->getJson(self::API . '/auth/me')->assertOk();
        $this->assertSame(1, $other->tokens()->count());
    }

    public function test_signing_out_other_devices_keeps_the_current_one(): void
    {
        $user = $this->makeUser('viewer');
        $a = $this->token($user);
        $b = $this->token($user);
        $c = $this->token($user);

        $this->using($a)->postJson(self::API . '/sessions/revoke-others')->assertOk()->assertJsonPath('revoked', 2);

        $this->using($a)->getJson(self::API . '/auth/me')->assertOk();
        $this->using($b)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->using($c)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->assertDatabaseHas('audit_logs', ['action' => 'sessions_revoked_others']);
    }

    public function test_recent_sign_ins_come_from_the_audit_log(): void
    {
        $user = $this->makeUser('viewer');
        $token = $this->postJson(self::API . '/auth/login', ['email' => $user->email, 'password' => 'Secret123!'])->assertOk()->json('token');

        $logins = $this->using($token)->getJson(self::API . '/sessions')->assertOk()->json('logins');

        $this->assertCount(1, $logins);
        $this->assertArrayHasKey('ip', $logins[0]);
    }

    public function test_only_admin_changes_report_defaults_and_monthly_users_may_read_them(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician', ['monthly.view']));
        $none = $this->token($this->makeUser('guest'));
        $data = ['manager_name' => 'Sok Dara', 'phone' => '096 63 77774', 'signer_title' => 'Head of Office', 'signer_name' => 'Sok Dara'];
        $url = self::API . '/settings/report-defaults';

        $this->using($tech)->putJson("$url/it_office", $data)->assertForbidden();
        $this->using($admin)->putJson("$url/stranger", $data)->assertNotFound();
        $this->using($admin)->putJson("$url/it_office", ['manager_name' => str_repeat('a', 151)] + $data)->assertUnprocessable();
        $this->using($admin)->putJson("$url/it_office", $data)->assertOk();
        $this->using($admin)->putJson("$url/it_office", ['phone' => null] + $data)->assertOk();
        $this->assertSame(1, DB::table('report_defaults')->count());

        $read = $this->using($tech)->getJson($url)->assertOk();
        $this->assertSame('Sok Dara', $read->json('it_office.manager_name'));
        $this->assertNull($read->json('it_office.phone'));
        $this->assertSame([], $read->json('it_faculty'));
        $this->using($none)->getJson($url)->assertForbidden();
        $this->assertDatabaseHas('audit_logs', ['action' => 'report_defaults_updated']);
    }

    public function test_system_information_is_for_admins_only(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician'));

        $this->using($tech)->getJson(self::API . '/system')->assertForbidden();
        $res = $this->using($admin)->getJson(self::API . '/system')->assertOk()
            ->assertJsonStructure(['app', 'environment', 'debug', 'laravel', 'php', 'database', 'timezone', 'server_time', 'disk_free_mb']);
        $this->assertTrue($res->json('database'));
    }

    public function test_resetting_the_appearance_and_removing_the_logo_are_admin_only(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician'));
        foreach (['name' => 'My Office', 'color' => '#112233', 'logo' => 'data:image/png;base64,iVBORw0KGgo=', 'footer_text' => 'Hello'] as $key => $value) {
            DB::table('settings')->insert(['key' => $key, 'value' => $value]);
        }

        $this->using($tech)->deleteJson(self::API . '/branding/logo')->assertForbidden();
        $this->using($tech)->postJson(self::API . '/branding/reset')->assertForbidden();

        $this->using($admin)->deleteJson(self::API . '/branding/logo')->assertOk();
        $this->assertDatabaseMissing('settings', ['key' => 'logo']);
        $this->assertDatabaseHas('settings', ['key' => 'name']);

        $this->using($admin)->postJson(self::API . '/branding/reset')->assertOk();
        $this->assertDatabaseMissing('settings', ['key' => 'name']);
        $this->assertDatabaseMissing('settings', ['key' => 'color']);
        $this->assertDatabaseHas('settings', ['key' => 'footer_text']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'branding_reset']);
    }
}
'@
Save-File "web/src/shared/theme/mode.js" @'
// Light / dark mode, shared by the top bar and the Settings page.
export const currentTheme = () => (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light')

export function setTheme(theme) {
  localStorage.setItem('theme', theme)
  document.documentElement.setAttribute('data-bs-theme', theme)
  window.dispatchEvent(new Event('themechange'))
}
'@
Save-File "web/src/features/settings/SettingsPage.jsx" @'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../shared/api/client'
import { when } from '../../shared/format'
import { tr, lang, switchLang } from '../../shared/i18n'
import { branding, loadBranding } from '../../shared/theme/branding'
import { currentTheme, setTheme } from '../../shared/theme/mode'

const FONTS_KM = ['Siemreap', 'Battambang', 'Kantumruy Pro', 'Noto Sans Khmer']
const FONTS_LATIN = ['Segoe UI', 'Arial', 'Times New Roman']
const PRESETS = ['#0d6efd', '#6366f1', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#059669', '#0891b2']
const DEFAULTS = { name: 'Campus IT', color: '#0d6efd', khmer_font: 'Siemreap', latin_font: 'Segoe UI', gradient: '0', logo: '' }
const HEX = /^#[0-9a-fA-F]{6}$/
const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]
const PIXELS_PER_SECOND = { slow: 45, normal: 80, fast: 130 }
const UNIT_KEYS = ['it_office', 'it_faculty']
const UNIT_NAME = { it_office: 'IT Technical Office', it_faculty: 'Faculty of IT' }
const BRAND = 'linear-gradient(135deg, var(--brand), #7c3aed)'

function Section({ icon, title, tone, adminOnly, className = 'col-lg-6', children }) {
  return (
    <div className={className}>
      <div className={`card panel-card ${tone} h-100`}>
        <div className="card-body">
          <div className="d-flex align-items-center gap-2 mb-3">
            <span className="rounded-3 d-inline-flex align-items-center justify-content-center text-white flex-shrink-0" style={{ width: 36, height: 36, background: BRAND }}><i className={`bi bi-${icon}`} /></span>
            <h6 className="mb-0 me-auto">{tr(title)}</h6>
            {adminOnly && <span className="badge text-bg-warning"><i className="bi bi-shield-lock" /> {tr('Admin only')}</span>}
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}

const Note = ({ note }) => (note ? <div className={`alert alert-${note.type} py-2`}>{note.text}</div> : null)

function PasswordInput({ value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false)
  return (
    <div className="input-group mb-2">
      <input className="form-control" type={show ? 'text' : 'password'} required value={value} placeholder={placeholder} autoComplete={autoComplete} onChange={e => onChange(e.target.value)} />
      <button type="button" className="btn btn-outline-secondary" onClick={() => setShow(!show)} aria-label={tr(show ? 'Hide password' : 'Show password')}><i className={`bi bi-${show ? 'eye-slash' : 'eye'}`} /></button>
    </div>
  )
}

const strength = p => {
  let s = 0
  if (p.length >= 8) s += 1
  if (p.length >= 12) s += 1
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s += 1
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s += 1
  return s
}
const STRENGTH = [['Too short', 'danger'], ['Weak', 'danger'], ['Fair', 'warning'], ['Good', 'info'], ['Strong', 'success']]

function device(ua = '') {
  const browser = ua.includes('Edg/') ? 'Edge' : ua.includes('OPR/') ? 'Opera' : ua.includes('Firefox/') ? 'Firefox' : ua.includes('Chrome/') ? 'Chrome' : ua.includes('Safari/') ? 'Safari' : ''
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  return [browser, os].filter(Boolean).join(' / ') || '-'
}

/* ---------- Account ---------- */

function PreferencesCard() {
  const [dark, setDark] = useState(currentTheme() === 'dark')
  useEffect(() => {
    const sync = () => setDark(currentTheme() === 'dark')
    window.addEventListener('themechange', sync)
    return () => window.removeEventListener('themechange', sync)
  }, [])
  return (
    <Section icon="sliders" title="Preferences" tone="p1">
      <div className="form-check form-switch fs-5 mb-3">
        <input className="form-check-input" type="checkbox" role="switch" id="dark-switch" checked={dark} onChange={e => { setTheme(e.target.checked ? 'dark' : 'light'); setDark(e.target.checked) }} />
        <label className="form-check-label" htmlFor="dark-switch"><i className={`bi bi-${dark ? 'moon-stars' : 'sun'} me-1`} />{tr('Dark mode')}</label>
      </div>
      <div className="small text-muted mb-1">{tr('Language')}</div>
      <div className="btn-group">
        {[['km', '\u1781\u17D2\u1798\u17C2\u179A'], ['en', 'English']].map(([code, label]) => (
          <button key={code} className="btn btn-outline-secondary" style={lang === code ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}} onClick={() => lang !== code && switchLang()}>{label}</button>
        ))}
      </div>
    </Section>
  )
}

function PasswordCard() {
  const empty = { current_password: '', password: '', password_confirmation: '' }
  const [f, setF] = useState(empty)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const score = strength(f.password)
  const [label, tone] = STRENGTH[score]
  const mismatch = f.password_confirmation !== '' && f.password !== f.password_confirmation
  const ready = f.current_password && f.password.length >= 8 && f.password === f.password_confirmation && f.password !== f.current_password

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      await api('/password', { method: 'PATCH', body: JSON.stringify(f) })
      setNote({ type: 'success', text: tr('Password changed') })
      setF(empty)
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section icon="key" title="Change password" tone="p2">
      <form onSubmit={submit}>
        <Note note={note} />
        <PasswordInput value={f.current_password} onChange={v => set('current_password', v)} placeholder={tr('Current password')} autoComplete="current-password" />
        <PasswordInput value={f.password} onChange={v => set('password', v)} placeholder={tr('New password (min 8)')} autoComplete="new-password" />
        {f.password && (
          <div className="mb-2">
            <div className="progress" style={{ height: 6 }}><div className={`progress-bar bg-${tone}`} style={{ width: `${(score / 4) * 100}%` }} /></div>
            <div className={`small text-${tone}`}>{tr(label)}</div>
          </div>
        )}
        <PasswordInput value={f.password_confirmation} onChange={v => set('password_confirmation', v)} placeholder={tr('Confirm new password')} autoComplete="new-password" />
        {mismatch && <div className="small text-danger mb-2">{tr('Passwords do not match')}</div>}
        <button className="btn btn-primary" disabled={busy || !ready}>{tr('Change password')}</button>
      </form>
    </Section>
  )
}

function SessionsCard() {
  const [data, setData] = useState(null)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api('/sessions').then(setData).catch(e => setNote({ type: 'danger', text: e.message })), [])
  useEffect(() => { load() }, [load])

  async function run(work, done) {
    setBusy(true)
    setNote(null)
    try {
      const res = await work()
      setNote({ type: 'success', text: done(res) })
      await load()
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const others = data ? data.tokens.filter(t => !t.current).length : 0

  return (
    <Section icon="laptop" title="Signed-in devices" tone="p3" className="col-12">
      <Note note={note} />
      {!data ? <div className="text-center"><div className="spinner-border spinner-border-sm" /></div> : (
        <div className="row g-3">
          <div className="col-lg-7">
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-2">
                <thead><tr><th>{tr('Signed in')}</th><th>{tr('Last used')}</th><th>{tr('Expires')}</th><th></th></tr></thead>
                <tbody>
                  {data.tokens.map(t => (
                    <tr key={t.id}>
                      <td className="text-nowrap">{when(t.created_at)}</td>
                      <td className="text-nowrap">{t.last_used_at ? when(t.last_used_at) : '-'}</td>
                      <td className="text-nowrap">{t.expires_at ? when(t.expires_at) : '-'}</td>
                      <td className="text-end text-nowrap">
                        {t.current
                          ? <span className="badge text-bg-success">{tr('This device')}</span>
                          : <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => window.confirm(tr('Sign out this device?')) && run(() => api(`/sessions/${t.id}`, { method: 'DELETE' }), () => tr('Device signed out'))}>{tr('Sign out')}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn btn-outline-danger btn-sm" disabled={busy || others === 0} onClick={() => window.confirm(tr('Sign out of all other devices?')) && run(() => api('/sessions/revoke-others', { method: 'POST' }), r => `${tr('Devices signed out')}: ${r.revoked}`)}>
              <i className="bi bi-box-arrow-right" /> {tr('Sign out of all other devices')} ({others})
            </button>
          </div>
          <div className="col-lg-5">
            <div className="small text-muted mb-1">{tr('Recent sign-ins')}</div>
            {data.logins.length === 0 ? <div className="text-muted small">{tr('No data')}</div> : data.logins.map((l, i) => (
              <div className="small border-bottom py-1" key={i}>
                <div>{when(l.created_at)}</div>
                <div className="text-muted">{device(l.user_agent)} &middot; {l.ip || '-'}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  )
}

/* ---------- Appearance ---------- */

function BrandPreview({ form, logo, footer }) {
  return (
    <div className="border rounded-3 overflow-hidden" style={{ fontFamily: `'${form.latin_font}', '${form.khmer_font}', sans-serif` }}>
      <div className="d-flex" style={{ minHeight: 210 }}>
        <div className="p-2 flex-shrink-0" style={{ width: 110, background: 'var(--bs-tertiary-bg)', borderRight: '1px solid var(--bs-border-color)' }}>
          <div className="d-flex align-items-center gap-1 mb-2" style={{ minHeight: 22 }}>
            {logo ? <img src={logo} alt="" style={{ height: 22, maxWidth: 28, objectFit: 'contain' }} /> : <span className="rounded flex-shrink-0" style={{ width: 16, height: 16, background: form.color }} />}
            <small className="fw-bold text-truncate">{form.name || '-'}</small>
          </div>
          {['Dashboard', 'Repairs', 'Reports'].map((x, i) => (
            <div key={x} className="rounded small px-2 py-1 mb-1 text-truncate" style={i === 0 ? { background: form.color, color: '#fff' } : {}}>{tr(x)}</div>
          ))}
        </div>
        <div className="flex-grow-1 p-2" style={form.gradient === '1' ? { backgroundImage: `linear-gradient(180deg, ${form.color}40, transparent 140px)` } : {}}>
          <div className="small fw-semibold mb-2">{tr('Dashboard')}</div>
          <div className="d-flex gap-2 mb-2">
            <div className="rounded-3 flex-fill" style={{ height: 46, background: `linear-gradient(135deg, ${form.color}, #7c3aed)` }} />
            <div className="rounded-3 flex-fill" style={{ height: 46, background: 'linear-gradient(135deg, #059669, #34d399)' }} />
          </div>
          <div className="rounded-3 border mb-2" style={{ height: 40 }} />
          <span className="btn btn-sm text-white" style={{ background: form.color, borderColor: form.color }}>{tr('Save')}</span>
        </div>
      </div>
      <div className="small text-white px-2 py-1 text-truncate" style={{ background: `linear-gradient(90deg, ${form.color}, #4c1d95)` }}>{footer || '\u00a0'}</div>
    </div>
  )
}

function AppearanceTab() {
  const [form, setForm] = useState({ ...DEFAULTS, ...branding })
  const [hex, setHex] = useState(form.color)
  const [pending, setPending] = useState('')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }))
  const logo = pending || branding.logo || ''

  useEffect(() => {
    const link = document.getElementById('preview-font') || document.head.appendChild(Object.assign(document.createElement('link'), { id: 'preview-font', rel: 'stylesheet' }))
    link.href = `https://fonts.googleapis.com/css2?family=${form.khmer_font.replaceAll(' ', '+')}&display=swap`
  }, [form.khmer_font])

  const pickColor = c => { set('color', c); setHex(c) }
  const typeHex = v => { setHex(v); if (HEX.test(v)) set('color', v) }

  function pickLogo(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) return setNote({ type: 'danger', text: tr('Use a PNG or JPG image') })
    if (file.size > 1000000) return setNote({ type: 'danger', text: tr('Logo must be under 1 MB') })
    const reader = new FileReader()
    reader.onload = () => { setPending(reader.result); setNote(null) }
    reader.readAsDataURL(file)
  }

  async function removeLogo() {
    if (pending) return setPending('')
    if (!window.confirm(tr('Remove the logo?'))) return
    try {
      await api('/branding/logo', { method: 'DELETE' })
      branding.logo = ''
      await loadBranding()
      setNote({ type: 'success', text: tr('Logo removed') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    }
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      await api('/branding', { method: 'POST', body: JSON.stringify({ name: form.name, color: form.color, khmer_font: form.khmer_font, latin_font: form.latin_font, gradient: form.gradient === '1', logo: pending || null }) })
      await loadBranding()
      setPending('')
      setNote({ type: 'success', text: tr('Appearance saved') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  async function reset() {
    if (!window.confirm(tr('Reset the appearance to default?'))) return
    try {
      await api('/branding/reset', { method: 'POST' })
      Object.assign(branding, DEFAULTS)
      await loadBranding()
      setForm({ ...DEFAULTS })
      setHex(DEFAULTS.color)
      setPending('')
      setNote({ type: 'success', text: tr('Appearance reset') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    }
  }

  return (
    <div className="row g-3">
      <Section icon="palette" title="Appearance" tone="p5" adminOnly>
        <form onSubmit={save}>
          <Note note={note} />
          <label className="form-label small mb-1">{tr('System name')}</label>
          <input className="form-control mb-3" required maxLength="60" value={form.name} onChange={e => set('name', e.target.value)} />

          <label className="form-label small mb-1">{tr('Logo')}</label>
          <div className="d-flex align-items-center gap-3 mb-3">
            <div className="rounded-3 border d-flex align-items-center justify-content-center bg-body-tertiary" style={{ width: 72, height: 72, overflow: 'hidden' }}>
              {logo ? <img src={logo} alt="" style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <i className="bi bi-image fs-3 text-muted" />}
            </div>
            <div>
              <label className="btn btn-sm btn-outline-primary mb-1"><i className="bi bi-upload" /> {tr('Choose image')}<input type="file" accept="image/png,image/jpeg" hidden onChange={pickLogo} /></label>
              {logo && <div><button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={removeLogo}>{tr('Remove logo')}</button></div>}
              <div className="form-text">{tr('PNG or JPG, under 1 MB')}</div>
            </div>
          </div>

          <label className="form-label small mb-1">{tr('Theme color')}</label>
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            {PRESETS.map(c => (
              <button type="button" key={c} aria-label={c} className="rounded-circle border-0" onClick={() => pickColor(c)}
                style={{ width: 28, height: 28, background: c, outline: form.color.toLowerCase() === c ? '3px solid var(--bs-body-color)' : 'none', outlineOffset: 2 }} />
            ))}
            <input className="form-control form-control-color" type="color" aria-label={tr('Theme color')} value={form.color} onChange={e => pickColor(e.target.value)} />
            <input className={`form-control ${HEX.test(hex) ? '' : 'is-invalid'}`} style={{ width: 110 }} maxLength="7" value={hex} onChange={e => typeHex(e.target.value)} />
          </div>

          <div className="row g-2 mb-3">
            <div className="col-md-6">
              <label className="form-label small mb-1">{tr('Khmer font')}</label>
              <select className="form-select" value={form.khmer_font} onChange={e => set('khmer_font', e.target.value)}>{FONTS_KM.map(f => <option key={f}>{f}</option>)}</select>
            </div>
            <div className="col-md-6">
              <label className="form-label small mb-1">{tr('Latin font')}</label>
              <select className="form-select" value={form.latin_font} onChange={e => set('latin_font', e.target.value)}>{FONTS_LATIN.map(f => <option key={f}>{f}</option>)}</select>
            </div>
          </div>

          <div className="form-check form-switch mb-3">
            <input className="form-check-input" type="checkbox" role="switch" id="gradient-switch" checked={form.gradient === '1'} onChange={e => set('gradient', e.target.checked ? '1' : '0')} />
            <label className="form-check-label" htmlFor="gradient-switch">{tr('Gradient background')}</label>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || !HEX.test(hex)}><i className="bi bi-save" /> {tr('Save appearance')}</button>
            <button type="button" className="btn btn-outline-secondary" onClick={reset}><i className="bi bi-arrow-counterclockwise" /> {tr('Reset to default')}</button>
          </div>
        </form>
      </Section>

      <Section icon="eye" title="Live preview" tone="p4">
        <BrandPreview form={form} logo={logo} footer={branding.footer_enabled !== '0' ? branding.footer_text : ''} />
        <div className="form-text mt-2">{tr('The preview changes as you edit. Nothing is applied until you save.')}</div>
      </Section>
    </div>
  )
}

/* ---------- Footer ---------- */

function FooterTab() {
  const [text, setText] = useState(branding.footer_text || '')
  const [enabled, setEnabled] = useState(branding.footer_enabled !== '0')
  const [speed, setSpeed] = useState(branding.footer_speed || 'normal')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(30)
  const first = useRef(null)
  const shown = text.trim()

  useEffect(() => {
    if (first.current) setSeconds(Math.max(8, first.current.offsetWidth / PIXELS_PER_SECOND[speed]))
  }, [text, speed, enabled])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      await api('/footer', { method: 'POST', body: JSON.stringify({ text, enabled, speed }) })
      await loadBranding()
      setNote({ type: 'success', text: tr('Footer saved') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="row g-3">
      <Section icon="card-text" title="Footer" tone="p3" adminOnly className="col-12">
        <div className="mb-3">
          <div className="small text-muted mb-1">{tr('Live preview')}</div>
          <div className="rounded-3 text-white overflow-hidden" style={{ background: 'linear-gradient(90deg, var(--brand), #4c1d95)', opacity: enabled && shown ? 1 : 0.45 }}>
            {enabled && shown ? (
              <div className="marquee">
                <div className="marquee-track" style={{ '--dur': `${seconds}s` }}>
                  <span className="marquee-item" ref={first}>{shown}</span>
                  <span className="marquee-item" aria-hidden="true">{shown}</span>
                </div>
              </div>
            ) : <div className="px-3 py-2 small">{tr('The footer is hidden')}</div>}
          </div>
        </div>
        <form onSubmit={save} style={{ maxWidth: 640 }}>
          <Note note={note} />
          <div className="form-check form-switch mb-3">
            <input className="form-check-input" type="checkbox" role="switch" id="footer-switch" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
            <label className="form-check-label" htmlFor="footer-switch">{tr('Show footer')}</label>
          </div>
          <label className="form-label small mb-1">{tr('Footer text')}</label>
          <textarea className="form-control" rows="3" maxLength="300" value={text} onChange={e => setText(e.target.value)} />
          <div className="d-flex justify-content-between small text-muted mb-2"><span>{tr('Leave empty to hide the footer')}</span><span>{text.length}/300</span></div>
          {text.includes('\\') && <div className="small text-warning mb-2"><i className="bi bi-exclamation-triangle" /> {tr('The text contains a backslash. Is it a typo?')}</div>}
          <div className="small text-muted mb-1">{tr('Scroll speed')}</div>
          <div className="btn-group mb-3">
            {SPEEDS.map(([value, label]) => (
              <button type="button" key={value} className="btn btn-outline-secondary" style={speed === value ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}} onClick={() => setSpeed(value)}>{tr(label)}</button>
            ))}
          </div>
          <div><button className="btn btn-primary" disabled={busy}><i className="bi bi-save" /> {tr('Save footer')}</button></div>
        </form>
      </Section>
    </div>
  )
}

/* ---------- Admin tools ---------- */

function ResetPasswordCard({ me }) {
  const [users, setUsers] = useState([])
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/users').then(setUsers).catch(e => setNote({ type: 'danger', text: e.message })) }, [])

  async function submit(e) {
    e.preventDefault()
    if (!window.confirm(tr('Reset this password? The user will be signed out everywhere.'))) return
    setBusy(true)
    setNote(null)
    try {
      await api(`/users/${id}/password`, { method: 'PATCH', body: JSON.stringify({ password }) })
      setNote({ type: 'success', text: tr('Password reset') })
      setPassword('')
      setId('')
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section icon="person-lock" title="Reset user password" tone="p6" adminOnly>
      <form onSubmit={submit}>
        <Note note={note} />
        <select className="form-select mb-2" required value={id} onChange={e => setId(e.target.value)}>
          <option value="" disabled>{tr('Select user')}</option>
          {users.filter(u => u.id !== me.id).map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
        </select>
        <PasswordInput value={password} onChange={setPassword} placeholder={tr('New password (min 8)')} autoComplete="new-password" />
        <button className="btn btn-warning" disabled={busy || !id || password.length < 8}>{tr('Reset')}</button>
      </form>
    </Section>
  )
}

function DefaultsCard() {
  const [all, setAll] = useState(null)
  const [unit, setUnit] = useState('it_office')
  const [f, setF] = useState({ manager_name: '', phone: '', signer_title: '', signer_name: '' })
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { api('/settings/report-defaults').then(setAll).catch(e => setNote({ type: 'danger', text: e.message })) }, [])
  useEffect(() => {
    const row = all?.[unit] || {}
    setF({ manager_name: row.manager_name || '', phone: row.phone || '', signer_title: row.signer_title || '', signer_name: row.signer_name || '' })
  }, [all, unit])
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      const saved = await api(`/settings/report-defaults/${unit}`, { method: 'PUT', body: JSON.stringify(f) })
      setAll(prev => ({ ...prev, [unit]: saved }))
      setNote({ type: 'success', text: tr('Defaults saved') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section icon="file-earmark-text" title="Report defaults" tone="p1" adminOnly>
      <div className="btn-group mb-3">
        {UNIT_KEYS.map(u => (
          <button type="button" key={u} className="btn btn-outline-secondary btn-sm" style={unit === u ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}} onClick={() => setUnit(u)}>{tr(UNIT_NAME[u])}</button>
        ))}
      </div>
      <form onSubmit={save}>
        <Note note={note} />
        <div className="row g-2">
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Manager')}</label><input className="form-control" maxLength="150" value={f.manager_name} onChange={e => set('manager_name', e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Phone')}</label><input className="form-control" maxLength="30" value={f.phone} onChange={e => set('phone', e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Signer title')}</label><textarea className="form-control" rows="2" maxLength="150" value={f.signer_title} onChange={e => set('signer_title', e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Signer name')}</label><input className="form-control" maxLength="150" value={f.signer_name} onChange={e => set('signer_name', e.target.value)} /></div>
        </div>
        <div className="form-text my-2">{tr('Used to fill each new monthly report.')}</div>
        <button className="btn btn-primary" disabled={busy || !all}>{tr('Save defaults')}</button>
      </form>
    </Section>
  )
}

function SystemCard() {
  const [s, setS] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => api('/system').then(r => { setS(r); setError('') }).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  const unsafe = s && s.debug && s.environment === 'production'
  const row = (label, value) => <tr key={label}><th className="fw-normal text-muted" style={{ width: '45%' }}>{tr(label)}</th><td>{value}</td></tr>

  return (
    <Section icon="hdd-stack" title="System information" tone="p4" adminOnly>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      {!s ? <div className="text-center"><div className="spinner-border spinner-border-sm" /></div> : (
        <>
          {unsafe && <div className="alert alert-danger py-2"><i className="bi bi-exclamation-octagon" /> {tr('Debug mode is ON in production. Set APP_DEBUG=false.')}</div>}
          <table className="table table-sm mb-2"><tbody>
            {row('Application', s.app)}
            {row('Environment', <span className={`badge text-bg-${s.environment === 'production' ? 'success' : 'secondary'}`}>{s.environment}</span>)}
            {row('Debug mode', <span className={`badge text-bg-${s.debug ? 'danger' : 'success'}`}>{s.debug ? 'ON' : 'OFF'}</span>)}
            {row('Database', <span className={`badge text-bg-${s.database ? 'success' : 'danger'}`}>{tr(s.database ? 'Connected' : 'Error')}</span>)}
            {row('Laravel', s.laravel)}
            {row('PHP', s.php)}
            {row('Server time', when(s.server_time))}
            {row('Free disk space', s.disk_free_mb == null ? '-' : `${(s.disk_free_mb / 1024).toFixed(1)} GB`)}
          </tbody></table>
        </>
      )}
      <button className="btn btn-sm btn-outline-secondary" onClick={load}><i className="bi bi-arrow-clockwise" /> {tr('Refresh')}</button>
    </Section>
  )
}

const FILE_MARK = 'campus-it-settings'

function TransferCard() {
  const [note, setNote] = useState(null)
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)

  async function exportFile() {
    setNote(null)
    try {
      let defaults = {}
      try { defaults = await api('/settings/report-defaults') } catch { /* optional */ }
      const data = {
        app: FILE_MARK, version: 1,
        branding: { name: branding.name, color: branding.color, khmer_font: branding.khmer_font, latin_font: branding.latin_font, gradient: branding.gradient, logo: branding.logo || '' },
        footer: { text: branding.footer_text || '', enabled: branding.footer_enabled !== '0', speed: branding.footer_speed || 'normal' },
        report_defaults: defaults,
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `settings_${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    }
  }

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    setPending(null)
    if (!file) return
    setNote(null)
    if (file.size > 2000000) return setNote({ type: 'danger', text: tr('File is too large') })
    try {
      const data = JSON.parse(await file.text())
      if (!data || data.app !== FILE_MARK || typeof data.branding !== 'object') throw new Error('bad')
      setPending({ name: file.name, data })
    } catch {
      setNote({ type: 'danger', text: tr('This is not a valid settings file') })
    }
  }

  async function apply() {
    const { branding: b, footer: f, report_defaults: d } = pending.data
    setBusy(true)
    setNote(null)
    const errors = []
    const step = async work => { try { await work() } catch (err) { errors.push(err.message) } }
    await step(() => api('/branding', { method: 'POST', body: JSON.stringify({ name: String(b.name || ''), color: String(b.color || ''), khmer_font: String(b.khmer_font || ''), latin_font: String(b.latin_font || ''), gradient: b.gradient === '1' || b.gradient === true, logo: b.logo || null }) }))
    if (f) await step(() => api('/footer', { method: 'POST', body: JSON.stringify({ text: String(f.text || ''), enabled: f.enabled !== false, speed: String(f.speed || 'normal') }) }))
    for (const unit of UNIT_KEYS) {
      const row = d?.[unit]
      if (row && typeof row === 'object') await step(() => api(`/settings/report-defaults/${unit}`, { method: 'PUT', body: JSON.stringify({ manager_name: row.manager_name || null, phone: row.phone || null, signer_title: row.signer_title || null, signer_name: row.signer_name || null }) }))
    }
    await loadBranding()
    setBusy(false)
    setPending(null)
    setNote(errors.length ? { type: 'warning', text: `${tr('Some settings were not applied')}: ${errors.join('; ')}` } : { type: 'success', text: tr('Settings imported') })
  }

  return (
    <Section icon="arrow-left-right" title="Export / Import settings" tone="p2" adminOnly>
      <Note note={note} />
      <p className="small text-muted">{tr('Save the appearance, footer and report defaults to a file before a demo or a server move.')}</p>
      <div className="d-flex flex-wrap gap-2 mb-2">
        <button className="btn btn-outline-primary" onClick={exportFile}><i className="bi bi-download" /> {tr('Export settings')}</button>
        <label className="btn btn-outline-secondary mb-0"><i className="bi bi-upload" /> {tr('Import settings')}<input type="file" accept=".json,application/json" hidden onChange={pick} /></label>
      </div>
      {pending && (
        <div className="alert alert-warning py-2 mb-0">
          <div className="mb-2">{pending.name}: {tr('This will replace the current appearance, footer and report defaults.')}</div>
          <button className="btn btn-sm btn-warning me-2" disabled={busy} onClick={apply}>{tr('Apply imported settings')}</button>
          <button className="btn btn-sm btn-secondary" onClick={() => setPending(null)}>{tr('Cancel')}</button>
        </div>
      )}
    </Section>
  )
}

/* ---------- page ---------- */

export default function SettingsPage({ user }) {
  const admin = user.is_admin
  const tabs = [['account', 'Account', 'person-gear'], ...(admin ? [['appearance', 'Appearance', 'palette'], ['footer', 'Footer', 'card-text'], ['admin', 'Admin tools', 'shield-lock']] : [])]
  const [tab, setTab] = useState('account')

  return (
    <div>
      <ul className="nav nav-pills gap-1 mb-3">
        {tabs.map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => setTab(id)}><i className={`bi bi-${icon}`} /> {tr(label)}</button>
          </li>
        ))}
      </ul>

      {tab === 'account' && (
        <div className="row g-3">
          <PreferencesCard />
          <PasswordCard />
          <SessionsCard />
        </div>
      )}
      {admin && tab === 'appearance' && <AppearanceTab />}
      {admin && tab === 'footer' && <FooterTab />}
      {admin && tab === 'admin' && (
        <div className="row g-3">
          <ResetPasswordCard me={user} />
          <DefaultsCard />
          <SystemCard />
          <TransferCard />
        </div>
      )}
    </div>
  )
}
'@
Save-File "web/src/features/monthly/MonthlyPage.jsx" @'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr, lang } from '../../shared/i18n'
import { UNITS, dayLine, monthLabel, signDateToday, suggestionLines } from './sentences'

const UNIT_KEYS = ['it_office', 'it_faculty']
const UNIT_NAME = { it_office: 'IT Technical Office', it_faculty: 'Faculty of IT' }
const LISTS = [['activities', 'Activities', 'p2'], ['challenges', 'Challenges', 'p3'], ['next_plans', 'Next plans', 'p1'], ['requests', 'Requests', 'p4']]

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const nextMonth = m => {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}
const monthEnd = m => {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)
}
const shiftMonth = (m, delta) => {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
const weekday = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === 'km' ? 'km-KH' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
const clean = list => list.map(s => String(s || '').trim()).filter(Boolean)

const blank = (unit, month, defaults) => ({
  submit_month: nextMonth(month),
  manager_name: defaults?.manager_name || '',
  phone: defaults?.phone || '',
  activities: [], challenges: [], next_plans: [], requests: [],
  lunar_date: '', sign_date: '',
  signer_title: defaults?.signer_title || UNITS[unit].signer,
  signer_name: defaults?.signer_name || '',
  status: 'draft',
})

const fromReport = r => ({
  submit_month: r.submit_month,
  manager_name: r.manager_name || '',
  phone: r.phone || '',
  activities: r.activities || [], challenges: r.challenges || [], next_plans: r.next_plans || [], requests: r.requests || [],
  lunar_date: r.lunar_date || '', sign_date: r.sign_date || '',
  signer_title: r.signer_title || '', signer_name: r.signer_name || '',
  status: r.status || 'draft',
})

function StatusBadge({ value }) {
  return <span className={`badge ${value === 'final' ? 'text-bg-success' : 'text-bg-warning'}`}>{tr(value === 'final' ? 'Final' : 'Draft')}</span>
}

function ListEditor({ title, tone, items, onChange, disabled, extra }) {
  const set = (i, v) => onChange(items.map((x, j) => (j === i ? v : x)))
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= items.length) return
    const next = [...items]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div className={`card panel-card ${tone} mb-3`}>
      <div className="card-body">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <h6 className="mb-0 me-auto">{tr(title)}</h6>
          {extra}
        </div>
        {items.length === 0 && <div className="text-muted small mb-3">{tr('Empty = none')}</div>}
        {items.map((text, i) => (
          <div className="d-flex gap-2 mb-2" key={i}>
            <span className="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0 text-white mt-1" style={{ width: 28, height: 28, fontSize: 13, background: 'var(--brand)' }}>{i + 1}</span>
            <textarea className="form-control" rows="2" maxLength="1000" disabled={disabled} value={text} onChange={e => set(i, e.target.value)} />
            {!disabled && (
              <div className="btn-group-vertical btn-group-sm">
                <button type="button" className="btn btn-outline-secondary" title={tr('Move up')} onClick={() => move(i, -1)}><i className="bi bi-chevron-up" /></button>
                <button type="button" className="btn btn-outline-secondary" title={tr('Move down')} onClick={() => move(i, 1)}><i className="bi bi-chevron-down" /></button>
                <button type="button" className="btn btn-outline-danger" title={tr('Delete')} onClick={() => onChange(items.filter((_, j) => j !== i))}><i className="bi bi-x-lg" /></button>
              </div>
            )}
          </div>
        ))}
        {!disabled && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => onChange([...items, ''])}><i className="bi bi-plus-lg" /> {tr('Add line')}</button>}
      </div>
    </div>
  )
}

function LogsPanel({ unit, month, logs, canCreate, canUpdate, reload }) {
  const first = `${month}-01`
  const last = monthEnd(month)
  const today = todayStr()
  const defaultDate = today >= first && today <= last ? today : first
  const [date, setDate] = useState(defaultDate)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { setDate(defaultDate) }, [defaultDate])

  const groups = useMemo(() => {
    const map = new Map()
    logs.forEach(l => {
      if (!map.has(l.log_date)) map.set(l.log_date, [])
      map.get(l.log_date).push(l)
    })
    return [...map]
  }, [logs])

  async function run(work) {
    setBusy(true)
    setError('')
    try {
      await work()
      await reload()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(e) {
    e.preventDefault()
    if (!text.trim() || busy) return
    if (await run(() => api('/monthly/logs', { method: 'POST', body: JSON.stringify({ unit, log_date: date, description: text }) }))) setText('')
  }

  async function saveEdit() {
    if (await run(() => api(`/monthly/logs/${editing.id}`, { method: 'PUT', body: JSON.stringify({ unit, log_date: editing.log_date, description: editing.description }) }))) setEditing(null)
  }

  const remove = l => window.confirm(`${tr('Delete this entry?')} ${l.description}`) && run(() => api(`/monthly/logs/${l.id}`, { method: 'DELETE' }))

  const stats = [
    ['Entries', logs.length, 'journal-text', 'g1', 'fs-3'],
    ['Days with entries', groups.length, 'calendar-check', 'g4', 'fs-3'],
    ['Last entry', logs.length ? logs[logs.length - 1].log_date : '-', 'clock-history', 'g2', 'fs-5'],
  ]

  return (
    <div>
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-3">
        {stats.map(([label, value, icon, tone, size]) => (
          <div className="col-12 col-md-4" key={label}>
            <div className={`gcard ${tone} p-3 h-100`}>
              <i className={`bi bi-${icon} gicon`} />
              <div className={`${size} fw-semibold lh-1 mt-2`}>{value}</div>
              <div className="small opacity-75 mt-1">{tr(label)}</div>
            </div>
          </div>
        ))}
      </div>

      {canCreate && (
        <form onSubmit={add} className="card border-0 shadow-sm mb-4" style={{ boxShadow: 'inset 4px 0 0 var(--brand), 0 .125rem .25rem rgba(0,0,0,.075)' }}>
          <div className="card-body">
            <div className="d-flex align-items-center gap-2 mb-3">
              <i className="bi bi-pencil-square" style={{ color: 'var(--brand)' }} />
              <h6 className="mb-0">{tr('New entry')}</h6>
              <span className="ms-auto small text-muted d-none d-md-inline">{tr('Ctrl+Enter to add')}</span>
            </div>
            <div className="row g-3">
              <div className="col-md-4 col-lg-3 col-xl-2">
                <label className="form-label small text-muted mb-1">{tr('Date')}</label>
                <input className="form-control" type="date" required min={first} max={today < last ? today : last} value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div className="col-md-8 col-lg-9 col-xl-10">
                <label className="form-label small text-muted mb-1">{tr('What was done')}</label>
                <textarea className="form-control" rows="3" required maxLength="500" value={text} onChange={e => setText(e.target.value)}
                  onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') add(e) }} />
                <div className="d-flex align-items-center mt-2">
                  <span className="small text-muted me-auto">{text.length}/500</span>
                  <button className="btn btn-primary px-4" disabled={busy || !text.trim()}><i className="bi bi-plus-lg" /> {tr('Add entry')}</button>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {groups.length === 0 ? (
        <div className="text-center text-muted py-5">
          <i className="bi bi-journal-text" style={{ fontSize: '3rem', opacity: 0.5 }} />
          <div className="mt-2">{tr('No entries this month')}</div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {groups.map(([d, items]) => (
            <div className="d-flex gap-3" key={d}>
              <div className="flex-shrink-0 text-center text-white rounded-3 shadow-sm align-self-start py-2" style={{ width: 66, background: 'linear-gradient(135deg, var(--brand), #7c3aed)' }}>
                <div className="fs-4 fw-bold lh-1">{Number(d.slice(8, 10))}</div>
                <div className="small opacity-75">{weekday(d)}</div>
              </div>
              <div className="flex-grow-1 d-flex flex-column gap-2" style={{ minWidth: 0 }}>
                {items.map(l => (editing?.id === l.id ? (
                  <div className="rounded-3 border p-3 bg-body" key={l.id} style={{ borderColor: 'var(--brand)' }}>
                    <div className="row g-2">
                      <div className="col-md-4 col-lg-3">
                        <input className="form-control form-control-sm" type="date" min={first} max={last} value={editing.log_date} onChange={e => setEditing({ ...editing, log_date: e.target.value })} />
                      </div>
                      <div className="col-12">
                        <textarea className="form-control" rows="3" maxLength="500" value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} />
                      </div>
                    </div>
                    <div className="d-flex gap-2 justify-content-end mt-2">
                      <button className="btn btn-sm btn-secondary" onClick={() => setEditing(null)}><i className="bi bi-x-lg" /> {tr('Cancel')}</button>
                      <button className="btn btn-sm btn-primary" disabled={busy} onClick={saveEdit}><i className="bi bi-check-lg" /> {tr('Save')}</button>
                    </div>
                  </div>
                ) : (
                  <div className="d-flex align-items-start gap-3 rounded-3 border p-3 bg-body-tertiary" key={l.id}>
                    <div className="flex-grow-1" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{l.description}</div>
                    {canUpdate && (
                      <div className="btn-group btn-group-sm flex-shrink-0">
                        <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setEditing({ id: l.id, log_date: l.log_date, description: l.description })}><i className="bi bi-pencil-square" /></button>
                        <button className="btn btn-outline-danger" title={tr('Delete')} disabled={busy} onClick={() => remove(l)}><i className="bi bi-trash" /></button>
                      </div>
                    )}
                  </div>
                )))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function HistoryPanel({ items, onOpen, canDelete, onDelete }) {
  if (items.length === 0) return <div className="text-center text-muted py-5"><i className="bi bi-folder2-open fs-1" /><div>{tr('No data')}</div></div>
  return (
    <div className="table-responsive">
      <table className="table table-sm table-hover align-middle">
        <thead><tr><th>{tr('Work month')}</th><th>{tr('Unit')}</th><th>{tr('Submission month')}</th><th>{tr('Status')}</th><th>{tr('Last updated')}</th><th></th></tr></thead>
        <tbody>
          {items.map(r => (
            <tr key={r.id}>
              <td>{r.report_month}</td><td>{tr(UNIT_NAME[r.unit] || r.unit)}</td><td>{r.submit_month}</td><td><StatusBadge value={r.status} /></td>
              <td className="text-nowrap">{String(r.updated_at || '').slice(0, 16)}</td>
              <td className="text-nowrap">
                <div className="btn-group btn-group-sm">
                  <button className="btn btn-outline-primary" onClick={() => onOpen(r)}><i className="bi bi-box-arrow-up-right" /> {tr('Open')}</button>
                  {canDelete && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => onDelete(r)}><i className="bi bi-trash" /></button>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function MonthlyPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
  const [unit, setUnit] = useState('it_office')
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [tab, setTab] = useState('logs')
  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [logs, setLogs] = useState([])
  const [suggest, setSuggest] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [withDate, setWithDate] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadLogs = useCallback(async (u, m) => setLogs(await api(`/monthly/logs?unit=${u}&month=${m}`)), [])
  const loadHistory = useCallback(() => api('/monthly/reports').then(setHistory).catch(() => {}), [])

  const load = useCallback(async (u, m) => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const [l, r, s, preset] = await Promise.all([
        api(`/monthly/logs?unit=${u}&month=${m}`),
        api(`/monthly/reports/${u}/${m}`),
        u === 'it_office' ? api(`/monthly/suggestions?month=${m}`) : Promise.resolve(null),
        api('/settings/report-defaults').catch(() => ({})),
      ])
      setLogs(l)
      setSuggest(s)
      setSaved(r.report)
      if (r.report) {
        setForm(fromReport(r.report))
        setDirty(false)
      } else {
        const saved = preset?.[u]
        const f = blank(u, m, saved && Object.values(saved).some(Boolean) ? saved : r.defaults)
        f.activities = l.map(x => dayLine(x.log_date, x.description, true))
        setForm(f)
        setDirty(f.activities.length > 0)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(unit, month) }, [unit, month, load])
  useEffect(() => { loadHistory() }, [loadHistory])

  const guard = go => { if (!dirty || window.confirm(tr('Discard unsaved changes?'))) go() }
  const update = (key, value) => { setForm(f => ({ ...f, [key]: value })); setDirty(true) }

  const canCreate = can('monthly.create')
  const canUpdate = can('monthly.update')
  const locked = !!saved && saved.status === 'final' && !user.is_admin
  const readOnly = locked || (saved ? !canUpdate : !canCreate)
  const lines = useMemo(() => (suggest ? suggestionLines(suggest) : []), [suggest])

  const addToActivities = texts => {
    const fresh = texts.filter(t => !form.activities.includes(t))
    if (fresh.length) update('activities', [...form.activities, ...fresh])
    setMessage(`+${fresh.length}`)
  }
  const pull = () => addToActivities(logs.map(l => dayLine(l.log_date, l.description, withDate)))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const body = { ...form, activities: clean(form.activities), challenges: clean(form.challenges), next_plans: clean(form.next_plans), requests: clean(form.requests) }
      const r = await api(`/monthly/reports/${unit}/${month}`, { method: 'PUT', body: JSON.stringify(body) })
      setSaved(r)
      setForm(fromReport(r))
      setDirty(false)
      setMessage(tr('Report saved'))
      loadHistory()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function exportWord() {
    setBusy(true)
    setError('')
    try {
      const { toBlob } = await import('./reportDocx')
      const u = UNITS[unit]
      const blob = await toBlob({
        monthLabel: monthLabel(month), submitLabel: monthLabel(form.submit_month || nextMonth(month)),
        unitLabel: u.label, unitName: u.name, managerName: form.manager_name, phone: form.phone,
        activities: form.activities, challenges: form.challenges, nextPlans: form.next_plans, requests: form.requests,
        lunarDate: form.lunar_date, signDate: form.sign_date, signerTitle: form.signer_title, signerName: form.signer_name,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `monthly_report_${unit}_${month}.docx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const openReport = r => guard(() => { setUnit(r.unit); setMonth(r.report_month); setTab('report') })
  const removeReport = r => {
    if (!window.confirm(tr('Delete this report?'))) return
    api(`/monthly/reports/${r.id}`, { method: 'DELETE' }).then(() => { loadHistory(); if (r.unit === unit && r.report_month === month) load(unit, month) }).catch(e => setError(e.message))
  }

  const field = (key, label, type = 'text', extra = {}, col = 'col-md-6') => (
    <div className={col}>
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} disabled={readOnly} value={form[key]} onChange={e => update(key, e.target.value)} {...extra} />
    </div>
  )

  return (
    <div>
      <div className="card border-0 shadow-sm mb-3" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--brand) 16%, var(--bs-body-bg)), var(--bs-body-bg) 70%)' }}>
        <div className="card-body d-flex flex-wrap align-items-center gap-3">
          <div className="rounded-3 d-flex align-items-center justify-content-center text-white flex-shrink-0" style={{ width: 52, height: 52, background: 'linear-gradient(135deg, var(--brand), #7c3aed)' }}>
            <i className="bi bi-file-earmark-text fs-3" />
          </div>
          <div className="me-auto">
            <h4 className="mb-0">{tr('Monthly reports')}</h4>
            <div className="text-muted small">{tr(UNIT_NAME[unit])} &middot; {monthLabel(month)}</div>
          </div>
          <div className="btn-group">
            {UNIT_KEYS.map(u => (
              <button key={u} className="btn btn-outline-secondary" style={unit === u ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}}
                onClick={() => unit !== u && guard(() => setUnit(u))}>
                <i className={`bi bi-${u === 'it_office' ? 'pc-display' : 'mortarboard'} me-1`} />{tr(UNIT_NAME[u])}
              </button>
            ))}
          </div>
          <div className="input-group" style={{ width: 'auto' }}>
            <button className="btn btn-outline-secondary" title={tr('Previous month')} onClick={() => guard(() => setMonth(shiftMonth(month, -1)))}><i className="bi bi-chevron-left" /></button>
            <input className="form-control" style={{ maxWidth: 190 }} type="month" aria-label={tr('Work month')} value={month} onChange={e => e.target.value && guard(() => setMonth(e.target.value))} />
            <button className="btn btn-outline-secondary" title={tr('Next month')} onClick={() => guard(() => setMonth(shiftMonth(month, 1)))}><i className="bi bi-chevron-right" /></button>
          </div>
        </div>
      </div>

      <ul className="nav nav-pills gap-1 mb-3">
        {[['logs', 'Daily log', 'journal-text'], ['report', 'Monthly report', 'file-earmark-text'], ['history', 'History', 'clock-history']].map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => setTab(id)}>
              <i className={`bi bi-${icon}`} /> {tr(label)}
              {id === 'logs' && <span className="badge text-bg-light ms-1">{logs.length}</span>}
              {id === 'report' && saved && <span className={`badge ms-1 ${saved.status === 'final' ? 'text-bg-success' : 'text-bg-warning'}`}>{tr(saved.status === 'final' ? 'Final' : 'Draft')}</span>}
            </button>
          </li>
        ))}
      </ul>

      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-info py-2">{message}</div>}

      {loading || !form ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div> : (
        <>
          {tab === 'logs' && <LogsPanel unit={unit} month={month} logs={logs} canCreate={canCreate} canUpdate={canUpdate} reload={() => loadLogs(unit, month)} />}

          {tab === 'history' && <HistoryPanel items={history} onOpen={openReport} canDelete={user.is_admin} onDelete={removeReport} />}

          {tab === 'report' && (
            <form onSubmit={save}>
              {locked && <div className="alert alert-warning py-2"><i className="bi bi-lock" /> {tr('This report is final')}</div>}
              {!saved && <div className="alert alert-secondary py-2">{tr('Not saved yet')}</div>}

              <div className="card panel-card p6 mb-3">
                <div className="card-body row g-2">
                  <div className="col-12 fw-semibold">{tr(UNIT_NAME[unit])} &middot; {monthLabel(month)}</div>
                  {field('manager_name', 'Manager', 'text', { required: true, maxLength: 150 })}
                  {field('phone', 'Phone', 'tel', { maxLength: 30 })}
                  {field('submit_month', 'Submission month', 'month', { required: true })}
                  <div className="col-md-6">
                    <label className="form-label small mb-0">{tr('Status')}</label>
                    <select className="form-select" disabled={readOnly} value={form.status} onChange={e => update('status', e.target.value)}>
                      <option value="draft">{tr('Draft')}</option><option value="final">{tr('Final')}</option>
                    </select>
                  </div>
                </div>
              </div>

              {!readOnly && lines.length > 0 && (
                <div className="card panel-card p4 mb-3">
                  <div className="card-body">
                    <div className="d-flex align-items-center mb-2">
                      <h6 className="mb-0 me-auto"><i className="bi bi-lightbulb" /> {tr('Suggestions from the system')}</h6>
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => addToActivities(lines)}>{tr('Add all')}</button>
                    </div>
                    {lines.map(t => (
                      <div className="d-flex align-items-start gap-2 mb-1" key={t}>
                        <button type="button" className="btn btn-sm btn-outline-secondary py-0" disabled={form.activities.includes(t)} onClick={() => addToActivities([t])}><i className="bi bi-plus-lg" /></button>
                        <span className="small">{t}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {LISTS.map(([key, label, tone]) => (
                <ListEditor key={key} title={label} tone={tone} items={form[key]} disabled={readOnly} onChange={v => update(key, v)}
                  extra={key === 'activities' && !readOnly && (
                    <>
                      <label className="form-check mb-0 small"><input className="form-check-input" type="checkbox" checked={withDate} onChange={e => setWithDate(e.target.checked)} /><span className="form-check-label">{tr('Add the date to each line')}</span></label>
                      <button type="button" className="btn btn-sm btn-outline-primary" disabled={logs.length === 0} onClick={pull}><i className="bi bi-arrow-down-circle" /> {tr('Pull from daily log')} ({logs.length})</button>
                    </>
                  )} />
              ))}

              <div className="card panel-card p5 mb-3">
                <div className="card-body row g-2">
                  {field('lunar_date', 'Lunar date', 'text', { maxLength: 200 }, 'col-12')}
                  <div className="col-md-8">
                    <label className="form-label small mb-0">{tr('Sign date')}</label>
                    <div className="input-group">
                      <input className="form-control" maxLength="200" disabled={readOnly} value={form.sign_date} onChange={e => update('sign_date', e.target.value)} />
                      {!readOnly && <button type="button" className="btn btn-outline-secondary" onClick={() => update('sign_date', signDateToday())}>{tr('Today')}</button>}
                    </div>
                  </div>
                  <div className="col-md-4" />
                  <div className="col-md-6">
                    <label className="form-label small mb-0">{tr('Signer title')}</label>
                    <textarea className="form-control" rows="2" maxLength="150" disabled={readOnly} value={form.signer_title} onChange={e => update('signer_title', e.target.value)} />
                  </div>
                  {field('signer_name', 'Signer name', 'text', { maxLength: 150 })}
                </div>
              </div>

              <div className="d-flex flex-wrap gap-2 align-items-center">
                {!readOnly && <button className="btn btn-primary" disabled={busy}><i className="bi bi-save" /> {tr('Save report')}</button>}
                <button type="button" className="btn btn-outline-success" disabled={busy} onClick={exportWord}><i className="bi bi-file-earmark-word" /> {tr('Export Word')}</button>
                {dirty && <span className="badge text-bg-warning">{tr('Unsaved changes')}</span>}
              </div>
            </form>
          )}
        </>
      )}
    </div>
  )
}
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("settings/report-defaults")) {
    $routes += @'

Route::prefix('v1')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Settings\Controllers\SettingsController::class;
    Route::get('sessions', [$c, 'sessions']);
    Route::post('sessions/revoke-others', [$c, 'revokeOthers']);
    Route::delete('sessions/{id}', [$c, 'revoke'])->whereNumber('id');
    Route::get('settings/report-defaults', [$c, 'reportDefaults']);
    Route::put('settings/report-defaults/{unit}', [$c, 'saveDefaults'])->whereIn('unit', ['it_office', 'it_faculty']);
    Route::get('system', [$c, 'system']);
    Route::post('branding/reset', [$c, 'resetBranding']);
    Route::delete('branding/logo', [$c, 'removeLogo']);
});
'@
    Save-File "backend/routes/api.php" $routes
}

$p = "web/src/shared/modules.jsx"
$c = Read-File $p
$pattern = "render: p => \(<><SettingsPage[\s\S]*?</>\)"
if ([regex]::IsMatch($c, $pattern)) {
    Save-File $p ([regex]::Replace($c, $pattern, "render: p => <SettingsPage user={p.user} />"))
} elseif (-not $c.Contains("render: p => <SettingsPage user={p.user} />")) {
    Write-Warning "Could not update the Settings menu entry in modules.jsx"
}

$p = "web/src/App.jsx"
$c = Read-File $p
if (-not $c.Contains("themechange")) {
    $anchor = "const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')"
    $sync = "`r`n  useEffect(() => { const sync = () => setDark(localStorage.getItem('theme') === 'dark'); window.addEventListener('themechange', sync); return () => window.removeEventListener('themechange', sync) }, [])"
    Save-File $p (Swap $c $anchor ($anchor + $sync))
}

Push-Location backend
php artisan migrate
Pop-Location