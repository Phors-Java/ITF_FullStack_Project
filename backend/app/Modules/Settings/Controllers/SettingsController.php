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