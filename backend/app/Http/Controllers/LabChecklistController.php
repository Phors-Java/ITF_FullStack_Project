<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Cloudinary\Cloudinary;

class LabChecklistController extends Controller
{
    /**
     * Return a configured Cloudinary instance.
     */
    private function cloudinary(): Cloudinary
    {
        return new Cloudinary([
            'cloud' => [
                'cloud_name' => config('services.cloudinary.cloud_name'),
                'api_key' => config('services.cloudinary.api_key'),
                'api_secret' => config('services.cloudinary.api_secret'),
            ],
            'url' => [
                'secure' => true,
            ],
        ]);
    }

    /**
     * Convert database JSON values to PHP arrays.
     */
    private function decodeJson($value, $default = null)
    {
        if ($value === null || $value === '') {
            return $default;
        }

        if (is_array($value)) {
            return $value;
        }

        $decoded = json_decode($value, true);

        return json_last_error() === JSON_ERROR_NONE
            ? $decoded
            : $default;
    }

    /**
     * Format a database row for the React checklist page.
     */
    private function formatReport($row): array
    {
        $evidence = $this->decodeJson($row->evidence_urls, []);

        return [
            'id' => (string) $row->id,
            'lab' => $row->lab,
            'date' => $row->checklist_date,
            'inspector' => $row->inspector_name,
            'checks' => $this->decodeJson($row->checklist_data, []),
            'cleanliness' => $this->decodeJson($row->cleanliness),
            'summary_note' => $row->issue_description,
            'evidence_image' => $evidence[0]['secure_url'] ?? null,
            'evidence_urls' => $evidence,
            'signatures' => $this->decodeJson($row->signatures, []),
            'created_at' => $row->created_at,
        ];
    }

    /**
     * GET /api/v1/lab-checklists
     */
    public function index(Request $request)
    {
        abort_unless(
            $request->user()->hasPermission('labs.view'),
            403
        );

        $query = DB::table('lab_checklists');

        if ($request->filled('lab')) {
            $query->where('lab', $request->query('lab'));
        }

        if ($request->filled('date')) {
            $query->whereDate(
                'checklist_date',
                $request->query('date')
            );
        }

        $reports = $query
            ->orderByDesc('checklist_date')
            ->orderByDesc('id')
            ->limit(200)
            ->get();

        return [
            'data' => $reports->map(
                fn ($row) => $this->formatReport($row)
            )->values(),
        ];
    }

    /**
     * POST /api/v1/lab-checklists
     */
    public function store(Request $request)
    {
        abort_unless(
            $request->user()->hasPermission('labs.update'),
            403
        );

        $validator = Validator::make($request->all(), [
            'lab' => 'required|in:LAB1,LAB2',
            'date' => 'required|date',
            'inspector' => 'required|string|max:150',
            'checks' => 'required|array',
            'cleanliness' => 'nullable',
            'summary_note' => 'nullable|string|max:5000',
            'evidence_image' => 'nullable|string',
            'signatures' => 'nullable|array',
        ]);

        $data = $validator->validate();

        $evidence = [];

        /*
         * Upload evidence image to Cloudinary.
         * The React page sends a Base64 data URL.
         */
        if (!empty($data['evidence_image'])) {
            $image = $data['evidence_image'];

            if (!preg_match(
                '/^data:image\/(jpeg|jpg|png|webp);base64,/i',
                $image,
                $matches
            )) {
                return response()->json([
                    'message' => 'Evidence must be a JPG, PNG or WEBP image.',
                ], 422);
            }

            $base64 = substr($image, strpos($image, ',') + 1);
            $binary = base64_decode($base64, true);

            if ($binary === false || strlen($binary) > 5 * 1024 * 1024) {
                return response()->json([
                    'message' => 'Evidence image must not exceed 5 MB.',
                ], 422);
            }

            $tempFile = tempnam(sys_get_temp_dir(), 'msm_lab_');

            if ($tempFile === false) {
                return response()->json([
                    'message' => 'Unable to prepare evidence image.',
                ], 500);
            }

            try {
                file_put_contents($tempFile, $binary);

                $imageInfo = @getimagesize($tempFile);

                if (!$imageInfo || !in_array(
                    $imageInfo['mime'],
                    ['image/jpeg', 'image/png', 'image/webp'],
                    true
                )) {
                    return response()->json([
                        'message' => 'Invalid evidence image.',
                    ], 422);
                }

                $upload = $this->cloudinary()
                    ->uploadApi()
                    ->upload($tempFile, [
                        'folder' => 'msm/lab-checklists',
                        'resource_type' => 'image',
                    ]);

                $evidence[] = [
                    'asset_id' => $upload['asset_id'] ?? null,
                    'public_id' => $upload['public_id'] ?? null,
                    'secure_url' => $upload['secure_url'],
                ];
            } finally {
                if (file_exists($tempFile)) {
                    @unlink($tempFile);
                }
            }
        }

        $id = DB::table('lab_checklists')->insertGetId([
            'lab' => $data['lab'],
            'checklist_date' => $data['date'],
            'inspector_name' => trim($data['inspector']),
            'checklist_data' => json_encode($data['checks']),
            'cleanliness' => array_key_exists('cleanliness', $data)
                ? json_encode($data['cleanliness'])
                : null,
            'issue_description' => $data['summary_note'] ?? null,
            'evidence_urls' => $evidence
                ? json_encode($evidence)
                : null,
            'signatures' => isset($data['signatures'])
                ? json_encode($data['signatures'])
                : null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $report = DB::table('lab_checklists')->where('id', $id)->first();

        \App\Models\AuditLog::record(
            'lab_checklist_created',
            $request->user()->id,
            null,
            null,
            [
                'lab' => $data['lab'],
                'date' => $data['date'],
                'inspector' => $data['inspector'],
            ]
        );

        return response()->json([
            'message' => 'Checklist saved successfully.',
            'data' => $this->formatReport($report),
        ], 201);
    }

    /**
     * DELETE /api/v1/lab-checklists/{id}
     */
    public function destroy(Request $request, int $id)
    {
        abort_unless(
            $request->user()->hasPermission('labs.update'),
            403
        );

        $report = DB::table('lab_checklists')
            ->where('id', $id)
            ->first();

        abort_unless($report, 404, 'Checklist not found.');

        DB::table('lab_checklists')
            ->where('id', $id)
            ->delete();

        \App\Models\AuditLog::record(
            'lab_checklist_deleted',
            $request->user()->id,
            null,
            [
                'id' => $id,
                'lab' => $report->lab,
                'date' => $report->checklist_date,
            ],
            null
        );

        return response()->json([
            'message' => 'Checklist deleted successfully.',
        ]);
    }
}
