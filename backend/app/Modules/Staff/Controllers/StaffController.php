<?php

namespace App\Modules\Staff\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class StaffController extends Controller
{
    private const KEYS = [
        'name',
        'gender',
        'position',
        'institution',
        'date_of_birth',
        'phone',
        'email',
        'work_hours',
        'start_date',
        'telegram_chat_id',
    ];

    private function can(Request $r, string $action): void
    {
        abort_unless(
            $r->user()->hasPermission("staff.$action"),
            403
        );
    }

    private function rules(?int $ignore = null): array
    {
        return [
            'name' => 'required|string|max:150',
            'gender' => 'required|in:male,female',
            'position' => 'required|string|max:100',
            'institution' => 'nullable|string|max:150',
            'date_of_birth' => 'nullable|date_format:Y-m-d|before:today',

            'phone' => [
                'nullable',
                'regex:/^[0-9+\-\s()]{6,20}$/',
            ],

            'email' => [
                'nullable',
                'email',
                'max:150',
                Rule::unique('staff_members', 'email')->ignore($ignore),
            ],

            'work_hours' => 'nullable|string|max:100',
            'start_date' => 'nullable|date_format:Y-m-d|before_or_equal:tomorrow',

            'telegram_chat_id' => [
                'nullable',
                'string',
                'max:100',
                Rule::unique('staff_members', 'telegram_chat_id')->ignore($ignore),
            ],
        ];
    }

    private function clean(array $input): array
    {
        $out = [];

        foreach (self::KEYS as $key) {
            $value = $input[$key] ?? null;

            $value = is_string($value)
                ? trim($value)
                : $value;

            $out[$key] = (
                $value === '' || $value === null
            ) ? null : $value;
        }

        if (is_string($out['email'])) {
            $out['email'] = strtolower($out['email']);
        }

        if (is_string($out['gender'])) {
            $out['gender'] = strtolower($out['gender']);
        }

        if (is_string($out['telegram_chat_id'])) {
            $out['telegram_chat_id'] = trim($out['telegram_chat_id']);
        }

        return $out;
    }

    /**
     * A photo is only changed when the request
     * carries a "photo" key.
     */
    private function photo(Request $r): array
    {
        if (! $r->has('photo')) {
            return [];
        }

        $photo = $r->input('photo');

        if ($photo === null || $photo === '') {
            return ['photo' => null];
        }

        $r->validate([
            'photo' => [
                'string',
                'max:300000',
                'regex:#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#',
            ],
        ]);

        $binary = base64_decode(
            substr($photo, strpos($photo, ',') + 1),
            true
        );

        $info = $binary
            ? @getimagesizefromstring($binary)
            : false;

        abort_unless(
            $info && in_array(
                $info['mime'],
                ['image/png', 'image/jpeg', 'image/webp'],
                true
            ),
            422,
            'Invalid image'
        );

        return ['photo' => $photo];
    }

    private function find(int $id)
    {
        return DB::table('staff_members')
            ->where('id', $id)
            ->first() ?? abort(404);
    }

    /**
     * Get all staff members.
     */
    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('staff_members')
            ->orderBy('name')
            ->get();
    }

    /**
     * Create staff member.
     */
    public function store(Request $request)
    {
        $this->can($request, 'create');

        $data = Validator::make(
            $this->clean($request->all()),
            $this->rules()
        )->validate();

        $data += $this->photo($request);

        $id = DB::table('staff_members')->insertGetId(
            $data + [
                'created_at' => now(),
                'updated_at' => now(),
            ]
        );

        AuditLog::record(
            'staff_created',
            $request->user()->id,
            null,
            null,
            [
                'id' => $id,
            ] + Arr::except($data, ['photo'])
        );

        return response()->json(
            $this->find($id),
            201
        );
    }

    /**
     * Update staff member.
     */
    public function update(Request $request, int $id)
    {
        $this->can($request, 'update');

        $old = $this->find($id);

        $data = Validator::make(
            $this->clean($request->all()),
            $this->rules($id)
        )->validate();

        $data += $this->photo($request);

        DB::table('staff_members')
            ->where('id', $id)
            ->update(
                $data + [
                    'updated_at' => now(),
                ]
            );

        AuditLog::record(
            'staff_updated',
            $request->user()->id,
            null,
            Arr::except((array) $old, ['photo']),
            [
                'id' => $id,
            ] + Arr::except($data, ['photo'])
        );

        return $this->find($id);
    }

    /**
     * Create a one-time Telegram linking URL.
     * Only admin can generate a link for a staff member.
     */
    public function createTelegramLink(Request $request, int $id)
    {
        abort_unless(
            $request->user()->hasRole('admin'),
            403
        );

        $staff = $this->find($id);

        // Generate a secure random one-time token.
        $token = bin2hex(random_bytes(32));

        // Store only the SHA-256 hash, never the raw token.
        $tokenHash = hash('sha256', $token);

        $expiresAt = now()->addMinutes(30);

        DB::table('staff_members')
            ->where('id', $id)
            ->update([
                'telegram_link_token' => $tokenHash,
                'telegram_link_expires_at' => $expiresAt,
                'updated_at' => now(),
            ]);

        AuditLog::record(
            'staff_telegram_link_created',
            $request->user()->id,
            null,
            null,
            [
                'staff_id' => $id,
                'staff_name' => $staff->name,
                'expires_at' => $expiresAt->toDateTimeString(),
            ]
        );

        $botUsername = 'MSM_Repair_Notification_bot';

        return response()->json([
            'message' => 'Telegram linking URL created.',
            'staff_id' => $id,
            'staff_name' => $staff->name,
            'telegram_url' => "https://t.me/{$botUsername}?start={$token}",
            'expires_at' => $expiresAt->toIso8601String(),
        ]);
    }

    /**
     * Delete staff member.
     */
    public function destroy(Request $request, int $id)
    {
        abort_unless(
            $request->user()->hasRole('admin'),
            403
        );

        $old = $this->find($id);

        DB::table('staff_members')
            ->where('id', $id)
            ->delete();

        AuditLog::record(
            'staff_deleted',
            $request->user()->id,
            null,
            Arr::except((array) $old, ['photo'])
        );

        return [
            'message' => 'Deleted',
        ];
    }

    /**
     * Import staff members.
     */
    public function import(Request $request)
    {
        $this->can($request, 'create');

        $request->validate([
            'rows' => 'required|array|min:1|max:500',
        ]);

        $created = 0;
        $skipped = [];

        foreach ($request->input('rows') as $index => $raw) {
            $row = is_array($raw)
                ? $raw
                : [];

            $number = (int) (
                $row['row'] ?? $index + 2
            );

            $data = $this->clean($row);

            $validator = Validator::make(
                $data,
                $this->rules()
            );

            if ($validator->fails()) {
                $skipped[] = [
                    'row' => $number,
                    'name' => $data['name'],
                    'reason' => $validator->errors()->first(),
                ];

                continue;
            }

            if (
                $data['phone'] &&
                DB::table('staff_members')
                    ->where('name', $data['name'])
                    ->where('phone', $data['phone'])
                    ->exists()
            ) {
                $skipped[] = [
                    'row' => $number,
                    'name' => $data['name'],
                    'reason' => 'Already exists (same name and phone)',
                ];

                continue;
            }

            DB::table('staff_members')->insert(
                $data + [
                    'created_at' => now(),
                    'updated_at' => now(),
                ]
            );

            $created++;
        }

        AuditLog::record(
            'staff_imported',
            $request->user()->id,
            null,
            null,
            [
                'created' => $created,
                'skipped' => count($skipped),
            ]
        );

        return [
            'created' => $created,
            'skipped' => $skipped,
        ];
    }
}
