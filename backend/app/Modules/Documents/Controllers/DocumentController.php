<?php

namespace App\Modules\Documents\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class DocumentController extends Controller
{
    private const TABLES = ['in' => 'documents_in', 'out' => 'documents_out'];
    private const IN_KEYS = ['bringer_name', 'phone', 'position', 'received_date', 'from_office', 'document_name'];
    private const OUT_KEYS = ['document_name', 'category', 'recipient', 'phone', 'sent_to', 'sent_date', 'received_date', 'status'];
    private const MIME = [
        'pdf' => 'application/pdf',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
    ];
    private const PHONE = '/^[0-9+\-\s()]{6,20}$/';

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("documents.$action"), 403);
    }

    private function table(string $kind): string
    {
        return self::TABLES[$kind] ?? abort(404);
    }

    private function find(string $table, int $id)
    {
        return DB::table($table)->where('id', $id)->first() ?? abort(404);
    }

    private function ext(): array
    {
        return array_keys(self::MIME);
    }

    private function rules(string $kind): array
    {
        if ($kind === 'in') {
            return [
                'bringer_name' => 'required|string|max:150',
                'phone' => ['required', 'regex:' . self::PHONE],
                'position' => 'required|string|max:100',
                'received_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
                'from_office' => 'required|string|max:150',
                'document_name' => 'required|string|max:200',
            ];
        }

        return [
            'document_name' => 'required|string|max:200',
            'category' => 'required|in:office,faculty',
            'recipient' => 'required|string|max:150',
            'phone' => ['nullable', 'regex:' . self::PHONE],
            'sent_to' => 'required|string|max:150',
            'sent_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
            'received_date' => 'nullable|date_format:Y-m-d|after_or_equal:sent_date|before_or_equal:tomorrow',
            'status' => 'required|in:done,pending',
        ];
    }

    private function validated(Request $request, string $kind): array
    {
        $keys = $kind === 'in' ? self::IN_KEYS : self::OUT_KEYS;
        $input = $request->all();
        $clean = [];
        foreach ($keys as $key) {
            $value = $input[$key] ?? null;
            $value = is_string($value) ? trim($value) : $value;
            $clean[$key] = ($value === '' || $value === null) ? null : $value;
        }
        foreach (['category', 'status'] as $key) {
            if (isset($clean[$key]) && is_string($clean[$key])) {
                $clean[$key] = strtolower($clean[$key]);
            }
        }

        return Validator::make($clean, $this->rules($kind))->validate();
    }

    private function listQuery(string $kind)
    {
        $query = DB::table($this->table($kind));
        if ($kind === 'in') {
            return $query->selectRaw('id, bringer_name, phone, position, received_date, from_office, document_name, attachment_name, attachment_size, (attachment_path IS NOT NULL) as has_attachment, created_at')
                ->orderByDesc('received_date')->orderByDesc('id');
        }

        return $query->orderByDesc('sent_date')->orderByDesc('id');
    }

    private function signatureOk(string $ext, string $path): bool
    {
        $head = (string) file_get_contents($path, false, null, 0, 12);

        return match (true) {
            $ext === 'pdf' => str_starts_with($head, '%PDF'),
            in_array($ext, ['jpg', 'jpeg'], true) => str_starts_with($head, "\xFF\xD8\xFF"),
            $ext === 'png' => str_starts_with($head, "\x89PNG"),
            $ext === 'webp' => substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WEBP',
            in_array($ext, ['docx', 'xlsx'], true) => str_starts_with($head, 'PK'),
            in_array($ext, ['doc', 'xls'], true) => str_starts_with($head, "\xD0\xCF\x11\xE0"),
            default => false,
        };
    }

    /** Validates and stores the uploaded attachment, returning the columns to save. */
    private function stored(Request $request): array
    {
        if (! $request->hasFile('attachment')) {
            return [];
        }
        $request->validate(['attachment' => 'file|max:5120|mimes:' . implode(',', $this->ext())]);
        $file = $request->file('attachment');
        $ext = strtolower((string) $file->getClientOriginalExtension());
        abort_unless(in_array($ext, $this->ext(), true), 422, 'This file type is not allowed');
        abort_unless($this->signatureOk($ext, $file->getRealPath()), 422, 'The file content does not match its type');

        $original = Arr::last(explode('/', str_replace('\\', '/', (string) $file->getClientOriginalName())));
        $name = preg_replace('/[\x00-\x1F\x7F\\\\\/:*?"<>|]+/u', '_', $original) ?? '';
        $name = Str::limit($name, 120, '');
        if ($name === '' || ! str_ends_with(strtolower($name), '.' . $ext)) {
            $name = Str::limit($name, 110, '') . '.' . $ext;
        }

        $path = Storage::disk('local')->putFileAs('documents', $file, Str::uuid() . '.' . $ext);
        abort_unless($path, 500, 'Could not save the file');

        return ['attachment_path' => $path, 'attachment_name' => $name, 'attachment_size' => $file->getSize()];
    }

    private function discard(?string $path): void
    {
        if ($path && str_starts_with($path, 'documents/')) {
            Storage::disk('local')->delete($path);
        }
    }

    public function index(Request $request, string $kind)
    {
        $this->can($request, 'view');

        return $this->listQuery($kind)->get();
    }

    public function store(Request $request, string $kind)
    {
        $this->can($request, 'create');
        $table = $this->table($kind);
        $data = $this->validated($request, $kind);
        $file = $kind === 'in' ? $this->stored($request) : [];

        try {
            $id = DB::table($table)->insertGetId($data + $file + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($file['attachment_path'] ?? null);
            throw $e;
        }
        AuditLog::record("documents_{$kind}_created", $request->user()->id, null, null, ['id' => $id] + $data + Arr::only($file, ['attachment_name']));

        return response()->json($this->listQuery($kind)->where('id', $id)->first(), 201);
    }

    public function update(Request $request, string $kind, int $id)
    {
        $this->can($request, 'update');
        $table = $this->table($kind);
        $old = $this->find($table, $id);
        $data = $this->validated($request, $kind);

        $changes = [];
        if ($kind === 'in') {
            $changes = $this->stored($request);
            if (! $changes && $request->boolean('remove_attachment')) {
                $changes = ['attachment_path' => null, 'attachment_name' => null, 'attachment_size' => null];
            }
        }

        try {
            DB::table($table)->where('id', $id)->update($data + $changes + ['updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($changes['attachment_path'] ?? null);
            throw $e;
        }
        if ($changes && ! empty($old->attachment_path)) {
            $this->discard($old->attachment_path);
        }
        AuditLog::record("documents_{$kind}_updated", $request->user()->id, null, Arr::except((array) $old, ['attachment_path']), ['id' => $id] + $data + Arr::only($changes, ['attachment_name']));

        return $this->listQuery($kind)->where('id', $id)->first();
    }

    public function destroy(Request $request, string $kind, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $table = $this->table($kind);
        $old = $this->find($table, $id);
        DB::table($table)->where('id', $id)->delete();
        $this->discard($old->attachment_path ?? null);
        AuditLog::record("documents_{$kind}_deleted", $request->user()->id, null, Arr::except((array) $old, ['attachment_path']));

        return ['message' => 'Deleted'];
    }

    public function markDone(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->find('documents_out', $id);
        $changes = ['status' => 'done', 'received_date' => $old->received_date ?: max(now('Asia/Phnom_Penh')->toDateString(), (string) $old->sent_date)];
        DB::table('documents_out')->where('id', $id)->update($changes + ['updated_at' => now()]);
        AuditLog::record('documents_out_done', $request->user()->id, null, Arr::only((array) $old, ['status', 'received_date']), $changes);

        return $this->listQuery('out')->where('id', $id)->first();
    }

    public function file(Request $request, int $id)
    {
        $this->can($request, 'view');
        $row = $this->find('documents_in', $id);
        $path = $row->attachment_path;
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        AuditLog::record('documents_in_file_opened', $request->user()->id, null, null, ['id' => $id, 'file' => $row->attachment_name]);

        return response(Storage::disk('local')->get($path), 200, [
            'Content-Type' => self::MIME[$ext] ?? 'application/octet-stream',
            'Content-Disposition' => "attachment; filename=\"download.$ext\"; filename*=UTF-8''" . rawurlencode((string) $row->attachment_name),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}