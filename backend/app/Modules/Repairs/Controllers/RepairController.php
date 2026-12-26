<?php

namespace App\Modules\Repairs\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Modules\Repairs\Models\RepairTicket;
use Cloudinary\Cloudinary;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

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

    private const DEFAULT_FACULTIES = ['FIT', 'FFL', 'FM'];

    private const DEFAULT_OFFICES = [
        'រដ្ឋបាល',
        'ផ្តល់ព័ត៌មាន',
        'សិក្សា',
        'ហិរញ្ញវត្ថុ',
        'បណ្ណាល័យ/កាហ្វេ',
    ];

    private function validationRules(): array
    {
        return $this->rules + [
            'photo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:5120',
        ];
    }

    /**
     * Upload repair photo to Cloudinary.
     */
    private function savePhoto(Request $request): ?string
    {
        if (! $request->hasFile('photo')) {
            return null;
        }

        $file = $request->file('photo');

        $cloudinary = new Cloudinary();

        $result = $cloudinary->uploadApi()->upload(
            $file->getRealPath(),
            [
                'folder' => 'msm/repairs',
                'resource_type' => 'image',
            ]
        );

        return $result['secure_url'] ?? null;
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
     * Public: Get Faculty and Office options for QR form.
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
    public function publicStore(Request $request)
    {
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

        $photoPath = $this->savePhoto($request);

        unset($data['photo']);

        if ($photoPath) {
            $data['image_path'] = $photoPath;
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
        abort_unless($request->user()->hasRole('admin'), 403);

        $data = $request->validate([
            'faculties' => 'required|array|min:1',
            'faculties.*' => 'required|string|max:100|distinct',
            'offices' => 'required|array|min:1',
            'offices.*' => 'required|string|max:100|distinct',
        ]);

        DB::transaction(function () use ($data) {
            DB::table('settings')->updateOrInsert(
                ['key' => 'repair_faculties'],
                ['value' => json_encode(array_values($data['faculties']))]
            );

            DB::table('settings')->updateOrInsert(
                ['key' => 'repair_offices'],
                ['value' => json_encode(array_values($data['offices']))]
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
     * Create repair ticket.
     */
    public function store(Request $request)
    {
        abort_unless(
            $request->user()->hasPermission('repairs.create'),
            403
        );

        $data = $request->validate($this->validationRules());

        $photoPath = $this->savePhoto($request);

        unset($data['photo']);

        if ($photoPath) {
            $data['image_path'] = $photoPath;
        }

        $ticket = RepairTicket::create(
            $data + [
                'technician_id' => $request->user()->id,
            ]
        );

        AuditLog::record(
            'repair_created',
            $request->user()->id,
            $ticket,
            null,
            $ticket->toArray()
        );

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

        $data = $request->validate($this->validationRules());

        // Upload new photo if provided.
        $newPhotoPath = $this->savePhoto($request);

        unset($data['photo']);

        // Save new Cloudinary URL to database.
        if ($newPhotoPath) {
            $data['image_path'] = $newPhotoPath;
        }

        // Update repair and record audit log.
        $updatedTicket = $this->mark(
            $request,
            $ticket,
            $data,
            'repair_updated'
        );

        // Delete old local photo only after successful update.
        if (
            $newPhotoPath &&
            $oldPhotoPath &&
            ! Str::startsWith(
                $oldPhotoPath,
                ['https://', 'http://']
            )
        ) {
            Storage::disk('local')->delete($oldPhotoPath);
        }

        return $updatedTicket;
    }

    /**
     * Mark repair as completed.
     */
    public function complete(Request $request, RepairTicket $ticket)
    {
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
     * Mark repair as returned.
     */
    public function giveBack(Request $request, RepairTicket $ticket)
    {
        abort_unless(
            $ticket->status === 'completed',
            422,
            'Repair is not completed yet'
        );

        return $this->mark(
            $request,
            $ticket,
            [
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

        abort_unless($ticket->image_path, 404);

        // New Cloudinary photos.
        if (
            Str::startsWith(
                $ticket->image_path,
                ['https://', 'http://']
            )
        ) {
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

        $old = $ticket->only(array_keys($changes));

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
}
