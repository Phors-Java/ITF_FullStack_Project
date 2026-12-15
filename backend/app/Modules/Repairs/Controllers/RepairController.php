<?php

namespace App\Modules\Repairs\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Modules\Repairs\Models\RepairTicket;
use Illuminate\Http\Request;

class RepairController extends Controller
{
    private array $rules = [
        'requester_type' => 'required|in:staff,lecturer,student',
        'requester_name' => 'required|string|max:255',
        'gender' => 'nullable|required_if:requester_type,student|in:male,female',
        'department' => 'nullable|string|max:255',
        'faculty' => 'nullable|required_if:requester_type,student|string|max:255',
        'academic_year' => 'nullable|required_if:requester_type,student|string|max:50',
        'room' => 'nullable|string|max:100',
        'item_name' => 'required|string|max:255',
        'issue' => 'required|string',
        'received_at' => 'required|date',
    ];

    public function index(Request $request)
    {
        abort_unless($request->user()->hasPermission('repairs.view'), 403);

        return RepairTicket::latest('id')->get();
    }

    public function store(Request $request)
    {
        abort_unless($request->user()->hasPermission('repairs.create'), 403);
        $ticket = RepairTicket::create($request->validate($this->rules) + ['technician_id' => $request->user()->id]);
        AuditLog::record('repair_created', $request->user()->id, $ticket);

        return response()->json($ticket, 201);
    }

    public function update(Request $request, RepairTicket $ticket)
    {
        return $this->mark($request, $ticket, $request->validate($this->rules), 'repair_updated');
    }

    public function complete(Request $request, RepairTicket $ticket)
    {
        return $this->mark($request, $ticket, ['status' => 'completed', 'completed_at' => now('Asia/Phnom_Penh')->toDateString()], 'repair_completed');
    }

    public function giveBack(Request $request, RepairTicket $ticket)
    {
        abort_unless($ticket->status === 'completed', 422, 'Repair is not completed yet');

        return $this->mark($request, $ticket, ['returned_at' => now('Asia/Phnom_Penh')->toDateString()], 'repair_returned');
    }

    private function mark(Request $request, RepairTicket $ticket, array $changes, string $action)
    {
        abort_unless($request->user()->hasPermission('repairs.update'), 403);
        $old = $ticket->only(array_keys($changes));
        $ticket->update($changes);
        AuditLog::record($action, $request->user()->id, $ticket, $old, $changes);

        return $ticket;
    }
}