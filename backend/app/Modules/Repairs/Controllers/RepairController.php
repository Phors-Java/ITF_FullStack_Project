<?php

namespace App\Modules\Repairs\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Modules\Repairs\Models\RepairTicket;
use App\Modules\Repairs\Services\RepairTelegramService;
use Cloudinary\Cloudinary;
use GuzzleHttp\Client;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RepairController extends Controller
{
    private array $rules = [
        'requester_type' => 'required|in:staff,lecturer,student',
        'requester_name' => 'required|string|max:255',
        'gender' => 'nullable|required_if:requester_type,student|in:male,female',
        'department' => 'nullable|required_if:requester_type,staff|string|max:255',
        'faculty' => 'nullable|required_if:requester_type,student,lecturer|string|max:255',
        'academic_year' => 'nullable|required_if:requester_type,student|string|max:50',
        'room' => 'nullable|string|max:100',
        'item_name' => 'required|string|max:255',
        'issue' => 'required|string',
        'received_at' => 'required|date',
    ];

    private const DEFAULT_FACULTIES = [
        'FIT',
        'FFL',
        'FM',
    ];

    private const DEFAULT_OFFICES = [
        'រដ្ឋបាល',
        'ផ្តល់ព័ត៌មាន',
        'សិក្សា',
        'ហិរញ្ញវត្ថុ',
        'បណ្ណាល័យ',
        'បច្ចេកទេស',
        'សន្តិសុខ',
        'ឡាយកាហ្វេ',
    ];

    private function validationRules(): array
    {
        return $this->rules + [
            'photo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:5120',
        ];
    }

    /**
     * Create Cloudinary client with SSL verification.
     */
    private function cloudinaryClient(): Cloudinary
    {
        $cloudinary = new Cloudinary();

        // Windows local development CA bundle.
        $caBundle = 'C:/PHP/extras/ssl/cacert.pem';

        // Render/Linux uses the system CA certificates.
        $verify = (
            PHP_OS_FAMILY === 'Windows' &&
            is_file($caBundle)
        ) ? $caBundle : true;

        $cloudinary->setHttpClient(
            new Client([
                'verify' => $verify,
                'timeout' => 60,
                'connect_timeout' => 15,
            ])
        );

        return $cloudinary;
    }

    /**
     * Upload repair photo to Cloudinary.
     */
    private function savePhoto(Request $request): ?array
    {
        if (! $request->hasFile('photo')) {
            return null;
        }

        try {
            $file = $request->file('photo');

            if (! $file->isValid()) {
                throw new \RuntimeException('Uploaded file is invalid.');
            }

            $cloudinary = $this->cloudinaryClient();

            $result = $cloudinary->uploadApi()->upload(
                $file->getRealPath(),
                [
                    'folder' => 'msm/repairs',
                    'resource_type' => 'image',
                ]
            );

            if (
                empty($result['secure_url']) ||
                empty($result['public_id'])
            ) {
                throw new \RuntimeException(
                    'Cloudinary did not return image information.'
                );
            }

            return [
                'secure_url' => $result['secure_url'],
                'public_id' => $result['public_id'],
            ];
        } catch (\Throwable $e) {
            Log::error(
                'Repair photo upload failed: ' . $e->getMessage()
            );

            throw ValidationException::withMessages([
                'photo' => 'Photo upload failed. Please try again.',
            ]);
        }
    }

    /**
     * Get Faculty and Office options.
     */
    private function getOptionList(string $key, array $defaults): array
    {
        $value = DB::table('settings')
            ->where('key', $key)
            ->value('value');

        $options = is_string($value)
            ? json_decode($value, true)
            : null;

        return is_array($options) && count($options)
            ? array_values($options)
            : $defaults;
    }

    /**
     * Public: Get options for QR form.
     */
    public function publicOptions()
    {
        return response()->json([
            'faculties' => $this->getOptionList(
                'repair_faculties',
                self::DEFAULT_FACULTIES
            ),
            'offices' => $this->getOptionList(
                'repair_offices',
                self::DEFAULT_OFFICES
            ),
        ]);
    }

    /**
     * Public: Submit repair request without login.
     */
    public function publicStore(
        Request $request,
        RepairTelegramService $telegram
    ) {
        $data = $request->validate([
            'requester_type' => 'required|in:staff,lecturer,student',
            'requester_name' => 'required|string|max:255',
            'gender' => 'nullable|required_if:requester_type,student|in:male,female',
            'department' => 'nullable|required_if:requester_type,staff|string|max:255',
            'faculty' => 'nullable|required_if:requester_type,student,lecturer|string|max:255',
            'academic_year' => 'nullable|required_if:requester_type,student|string|max:50',
            'room' => 'nullable|string|max:100',
            'item_name' => 'required|string|max:255',
            'issue' => 'required|string|max:5000',
            'photo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:5120',
        ]);

        // Validate Faculty.
        if (in_array($data['requester_type'], ['student', 'lecturer'], true)) {
            abort_unless(
                in_array(
                    $data['faculty'],
                    $this->getOptionList(
                        'repair_faculties',
                        self::DEFAULT_FACULTIES
                    ),
                    true
                ),
                422,
                'Invalid faculty selected.'
            );
        }

        // Validate Office.
        if ($data['requester_type'] === 'staff') {
            abort_unless(
                in_array(
                    $data['department'],
                    $this->getOptionList(
                        'repair_offices',
                        self::DEFAULT_OFFICES
                    ),
                    true
                ),
                422,
                'Invalid office selected.'
            );
        }

        // Upload photo only once.
        $photo = $this->savePhoto($request);

        unset($data['photo']);

        if ($photo) {
            $data['image_path'] = $photo['secure_url'];
            $data['cloudinary_public_id'] = $photo['public_id'];
        }

        $ticket = RepairTicket::create($data + [
            'technician_id' => null,
            'status' => 'pending',
            'received_at' => now('Asia/Phnom_Penh')->toDateString(),
        ]);

        AuditLog::record(
            'repair_created',
            null,
            $ticket,
            null,
            $ticket->toArray()
        );

        // Telegram failure must not prevent the QR request from being saved.
        try {
            $telegram->notifyNewRequest($ticket, 'QR Code');
        } catch (\Throwable $e) {
            Log::warning(
                'Repair Telegram notification failed.',
                ['ticket_id' => $ticket->id]
            );
        }

        return response()->json([
            'message' => 'Repair request submitted successfully.',
            'ticket_id' => $ticket->id,
        ], 201);
    }

    /**
     * Admin: Update Faculty and Office options.
     */
    public function savePublicOptions(Request $request)
    {
        abort_unless(
            $request->user()->hasRole('admin'),
            403
        );

        $data = $request->validate([
            'faculties' => 'required|array|min:1',
            'faculties.*' => 'required|string|max:100|distinct',
            'offices' => 'required|array|min:1',
            'offices.*' => 'required|string|max:100|distinct',
        ]);

        DB::transaction(function () use ($data) {
            DB::table('settings')->updateOrInsert(
                ['key' => 'repair_faculties'],
                [
                    'value' => json_encode(
                        array_values($data['faculties']),
                        JSON_UNESCAPED_UNICODE
                    ),
                ]
            );

            DB::table('settings')->updateOrInsert(
                ['key' => 'repair_offices'],
                [
                    'value' => json_encode(
                        array_values($data['offices']),
                        JSON_UNESCAPED_UNICODE
                    ),
                ]
            );
        });

        AuditLog::record(
            'repair_options_updated',
            $request->user()->id
        );

        return response()->json([
            'message' => 'Repair options saved successfully.',
        ]);
    }

    /**
     * Get all repair tickets.
     */
    public function index(Request $request)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.view'),
            403
        );

        return RepairTicket::latest('id')->get();
    }

    /**
     * Repair Report.
     *
     * GET /api/v1/repairs/report
     */
    public function report(Request $request)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.view'),
            403
        );

        $filters = $request->validate([
            'from' => 'nullable|date',
            'to' => 'nullable|date|after_or_equal:from',
            'requester_type' => 'nullable|in:staff,lecturer,student',
        ]);

        $query = RepairTicket::query()
            ->when(
                $filters['from'] ?? null,
                fn ($q, $date) => $q->whereDate('received_at', '>=', $date)
            )
            ->when(
                $filters['to'] ?? null,
                fn ($q, $date) => $q->whereDate('received_at', '<=', $date)
            )
            ->when(
                $filters['requester_type'] ?? null,
                fn ($q, $type) => $q->where('requester_type', $type)
            );

        $tickets = $query
            ->orderBy('requester_type')
            ->orderBy('received_at')
            ->get([
                'id',
                'requester_type',
                'requester_name',
                'gender',
                'department',
                'faculty',
                'academic_year',
                'room',
                'item_name',
                'issue',
                'status',
                'received_at',
                'completed_at',
                'returned_at',
            ]);

        $summary = [
            'total' => $tickets->count(),
            'staff' => $tickets->where('requester_type', 'staff')->count(),
            'lecturer' => $tickets->where('requester_type', 'lecturer')->count(),
            'student' => $tickets->where('requester_type', 'student')->count(),
            'pending' => $tickets->where('status', 'pending')->count(),
            'in_progress' => $tickets->where('status', 'in_progress')->count(),
            'completed' => $tickets->where('status', 'completed')->count(),
            'returned' => $tickets->where('status', 'returned')->count(),
        ];

        return response()->json([
            'school_year' => $request->query('school_year', '2025-2026'),
            'filters' => $filters,
            'summary' => $summary,
            'groups' => [
                'staff' => $tickets->where('requester_type', 'staff')->values(),
                'lecturer' => $tickets->where('requester_type', 'lecturer')->values(),
                'student' => $tickets->where('requester_type', 'student')->values(),
            ],
        ]);
    }

    /**
     * Create repair ticket manually.
     */
    public function store(
        Request $request,
        RepairTelegramService $telegram
    ) {
        abort_unless(
            $request->user()->hasPermission('repairs.create'),
            403
        );

        $data = $request->validate(
            $this->validationRules()
        );

        // Upload photo only once.
        $photo = $this->savePhoto($request);

        unset($data['photo']);

        if ($photo) {
            $data['image_path'] = $photo['secure_url'];
            $data['cloudinary_public_id'] = $photo['public_id'];
        }

        $ticket = RepairTicket::create(
            $data + [
                'technician_id' => $request->user()->id,
                'status' => 'pending',
            ]
        );

        AuditLog::record(
            'repair_created',
            $request->user()->id,
            $ticket,
            null,
            $ticket->toArray()
        );

        // Telegram failure must not prevent the manual ticket from being saved.
        try {
            $telegram->notifyNewRequest($ticket, 'Manual');
        } catch (\Throwable $e) {
            Log::warning(
                'Repair Telegram notification failed.',
                ['ticket_id' => $ticket->id]
            );
        }

        return response()->json($ticket, 201);
    }

    /**
     * Update repair ticket.
     */
    public function update(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.update'),
            403
        );

        $oldPhotoPath = $ticket->image_path;
        $oldPublicId = $ticket->cloudinary_public_id;

        $data = $request->validate(
            $this->validationRules()
        );

        $newPhoto = $this->savePhoto($request);

        unset($data['photo']);

        if ($newPhoto) {
            $data['image_path'] = $newPhoto['secure_url'];
            $data['cloudinary_public_id'] = $newPhoto['public_id'];
        }

        $updatedTicket = $this->mark(
            $request,
            $ticket,
            $data,
            'repair_updated'
        );

        // Delete old image only after the new image is saved.
        if ($newPhoto) {
            if ($oldPublicId) {
                $this->deleteCloudinaryPhoto($oldPublicId);
            } elseif (
                $oldPhotoPath &&
                ! Str::startsWith(
                    $oldPhotoPath,
                    ['https://', 'http://']
                )
            ) {
                Storage::disk('local')->delete($oldPhotoPath);
            }
        }

        return $updatedTicket;
    }

    /**
     * Start repairing a pending ticket.
     */
    public function start(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.update'),
            403
        );

        abort_unless(
            $ticket->status === 'pending',
            422,
            'Only pending repairs can be started.'
        );

        return $this->mark(
            $request,
            $ticket,
            [
                'status' => 'in_progress',
            ],
            'repair_started'
        );
    }

    /**
     * Mark an in-progress repair as completed.
     */
    public function complete(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.update'),
            403
        );

        abort_unless(
            $ticket->status === 'in_progress',
            422,
            'Only repairs in progress can be completed.'
        );

        return $this->mark(
            $request,
            $ticket,
            [
                'status' => 'completed',
                'completed_at' => now('Asia/Phnom_Penh')->toDateString(),
            ],
            'repair_completed'
        );
    }

    /**
     * Mark a completed repair as returned.
     * Available for Student, Lecturer and Staff tickets.
     */
    public function giveBack(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.update'),
            403
        );

        abort_unless(
            $ticket->status === 'completed',
            422,
            'Repair is not completed yet.'
        );

        abort_if(
            $ticket->returned_at !== null,
            422,
            'This repair has already been returned.'
        );

        return $this->mark(
            $request,
            $ticket,
            [
                'status' => 'returned',
                'returned_at' => now('Asia/Phnom_Penh')->toDateString(),
            ],
            'repair_returned'
        );
    }

    /**
     * Display repair photo.
     */
    public function photo(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.view'),
            403
        );

        abort_unless(
            $ticket->image_path,
            404
        );

        // Cloudinary photos.
        if (Str::startsWith($ticket->image_path, ['https://', 'http://'])) {
            return redirect()->away($ticket->image_path);
        }

        // Existing local photos.
        abort_unless(
            Storage::disk('local')->exists($ticket->image_path),
            404
        );

        return Storage::disk('local')->response(
            $ticket->image_path
        );
    }

    /**
     * Update ticket and record audit log.
     */
    private function mark(
        Request $request,
        RepairTicket $ticket,
        array $changes,
        string $action
    ) {
        abort_unless(
            $request->user()->hasPermission('repairs.update'),
            403
        );

        $old = $ticket->only(
            array_keys($changes)
        );

        $ticket->update($changes);

        AuditLog::record(
            $action,
            $request->user()->id,
            $ticket,
            $old,
            $ticket->fresh()->toArray()
        );

        return $ticket->fresh();
    }

    /**
     * Delete Cloudinary photo safely.
     */
    private function deleteCloudinaryPhoto(?string $publicId): void
    {
        if (! $publicId) {
            return;
        }

        // Only delete images inside MSM repairs folder.
        if (! Str::startsWith($publicId, 'msm/repairs/')) {
            Log::warning(
                'Skipped deleting Cloudinary image outside MSM repairs folder.',
                ['public_id' => $publicId]
            );

            return;
        }

        try {
            $cloudinary = $this->cloudinaryClient();

            $cloudinary->uploadApi()->destroy(
                $publicId,
                [
                    'resource_type' => 'image',
                ]
            );
        } catch (\Throwable $e) {
            Log::error(
                'Cloudinary photo deletion failed: ' . $e->getMessage(),
                ['public_id' => $publicId]
            );
        }
    }

    /**
     * Delete repair ticket.
     */
    public function destroy(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $request->user()->hasRole('admin'),
            403
        );

        AuditLog::record(
            'repair_deleted',
            $request->user()->id,
            $ticket,
            $ticket->toArray()
        );

        $publicId = $ticket->cloudinary_public_id;

        $ticket->delete();

        if ($publicId) {
            $this->deleteCloudinaryPhoto($publicId);
        }

        return [
            'message' => 'Deleted',
        ];
    }
}
