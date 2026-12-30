import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import payrollService from '../../../../services/payrollService';
import { employeeManagementService } from '../../../../services/employeeService';
import { SalarySection, SalaryConfigModal, emptySalary, formToBody } from '../payroll/SalaryForm';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { FilePreview } from '../components/FilePreview';
import ChangeBrandModal from '../components/ChangeBrandModal';
import ManageBrandsModal from '../components/ManageBrandsModal';
import ManageDepartmentsModal from '../components/ManageDepartmentsModal';
import {
  Users,
  Search,
  Plus,
  UserCheck,
  UserX,
  Building2,
  Mail,
  Phone,
  Calendar,
  Briefcase,
  X,
  Edit2,
  Eye,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

export const EmployeeDirectoryPage = ({ onNavigate }) => {
  const {
    employees,
    brandsList,
    activeBrandId,
    shifts,
    handleCreateEmployee,
    handleUpdateEmployee,
    handleToggleStatus,
    handleDeleteEmployee,
    isLoading,
    fetchEmployees,
    showAlert,
  } = useEmployee();
  const isSuper = useLocation().pathname.startsWith('/super-admin');
  const [brandFor, setBrandFor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [manageBrandsFor, setManageBrandsFor] = useState(null);
  const [manageDeptsOpen, setManageDeptsOpen] = useState(false);
  const [deptDocs, setDeptDocs] = useState([]);

  const loadDepartments = useCallback(() => {
    const params = activeBrandId && activeBrandId !== 'ALL' ? { brandId: activeBrandId } : {};
    return employeeManagementService
      .listDepartments(params)
      .then((r) => setDeptDocs(r.departments || []))
      .catch(() => {});
  }, [activeBrandId]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState(useLocation().state?.status || 'ALL');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedProfileEmp, setSelectedProfileEmp] = useState(null);
  const [preview, setPreview] = useState(null); // { files, index } : employee document shown inside the page
  const [editingEmp, setEditingEmp] = useState(null);
  const [editError, setEditError] = useState(''); // why the last "Update Record" was refused
  const [salaryOn, setSalaryOn] = useState(false);
  const [salaryForm, setSalaryForm] = useState(emptySalary());
  const [salaryFor, setSalaryFor] = useState(null);

  // New Employee Form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  // Follows the brand selected at the top of the panel; with "All Brands" it must be chosen (nothing is preset)
  const fixedBrand = activeBrandId && activeBrandId !== 'ALL' ? activeBrandId : '';
  const [brandId, setBrandId] = useState(fixedBrand);
  useEffect(() => { setBrandId(fixedBrand); }, [fixedBrand, isAddModalOpen]);

  // Dynamic department list from MongoDB (plus any legacy names already on employees so nothing disappears)
  const activeDeptNamesFor = useCallback(
    (targetBrand) => {
      const names = deptDocs
        .filter((d) => d.isActive !== false && (!targetBrand || targetBrand === 'ALL' || d.brandId === 'ALL' || d.brandId === targetBrand))
        .map((d) => d.name);
      return [...new Set(names)].sort((a, b) => a.localeCompare(b));
    },
    [deptDocs]
  );
  const filterDepartments = useMemo(() => {
    const names = new Set([
      ...deptDocs.map((d) => d.name),
      ...(employees || []).map((e) => e.department).filter(Boolean),
    ]);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [deptDocs, employees]);
  const addDepartmentOptions = useMemo(() => activeDeptNamesFor(brandId), [activeDeptNamesFor, brandId]);
  const editDepartmentOptions = useMemo(() => {
    const opts = activeDeptNamesFor(editingEmp?.brandId);
    if (editingEmp?.department && !opts.includes(editingEmp.department)) return [editingEmp.department, ...opts];
    return opts;
  }, [activeDeptNamesFor, editingEmp]);

  const designationsFor = useCallback(
    (deptName, targetBrand) => {
      if (!deptName) return [];
      const matches = deptDocs.filter(
        (d) =>
          d.isActive !== false &&
          d.name?.toLowerCase() === deptName.toLowerCase() &&
          (!targetBrand || targetBrand === 'ALL' || d.brandId === 'ALL' || d.brandId === targetBrand)
      );
      return [...new Set(matches.flatMap((d) => d.designations || []))].sort((a, b) => a.localeCompare(b));
    },
    [deptDocs]
  );
  const addDesignationOptions = useMemo(() => designationsFor(department, brandId), [designationsFor, department, brandId]);
  const editDesignationOptions = useMemo(
    () => designationsFor(editingEmp?.department, editingEmp?.brandId),
    [designationsFor, editingEmp]
  );

  useEffect(() => {
    if (!addDepartmentOptions.length) return;
    if (!department || !addDepartmentOptions.includes(department)) {
      setDepartment(addDepartmentOptions[0]);
    }
  }, [addDepartmentOptions, department]);
  const [employmentType, setEmploymentType] = useState('Full-time');
  const [shiftName, setShiftName] = useState(shifts[0]?.name || 'Standard Shift');
  const [emgName, setEmgName] = useState('');
  const [emgPhone, setEmgPhone] = useState('');
  const [notes, setNotes] = useState('');

  // Filtered employees
  const filteredEmployees = (employees || []).filter((emp) => {
    if (activeBrandId && activeBrandId !== 'ALL') {
      const ids = emp.brandIds?.length ? emp.brandIds : (emp.brandId ? [emp.brandId] : []);
      if (!ids.includes(activeBrandId)) return false;
    }
    if (departmentFilter !== 'ALL' && emp.department !== departmentFilter) return false;
    if (statusFilter === 'CURRENT') { if (!['Active', 'On Leave'].includes(emp.employmentStatus)) return false; }
    else if (statusFilter !== 'ALL' && emp.employmentStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        emp.fullName?.toLowerCase().includes(q) ||
        emp.employeeId?.toLowerCase().includes(q) ||
        emp.email?.toLowerCase().includes(q) ||
        emp.phone?.includes(q) ||
        emp.designation?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPhone('');
    setDesignation('');
    setDepartment(addDepartmentOptions[0] || '');
    setEmploymentType('Full-time');
    setEmgName('');
    setEmgPhone('');
    setNotes('');
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    const brandObj = brandsList.find((b) => b.id === brandId);
    const shiftObj = shifts.find((s) => s.name === shiftName) || shifts[0];

    const payload = {
      fullName,
      email,
      phone,
      designation: designation || 'Associate',
      department,
      brandId,
      brandName: brandObj?.name || '',
      employmentType,
      shift: shiftObj || {
        name: shiftName,
        startTime: '09:30',
        endTime: '18:30',
      },
      emergencyContact: { name: emgName, phone: emgPhone },
      notes,
    };

    const res = await handleCreateEmployee(payload);
    if (res.success) {
      if (salaryOn && res.employee?._id) {
        try {
          await payrollService.saveSalary(brandId, res.employee._id, formToBody({ ...salaryForm, bank: { ...salaryForm.bank, accountHolder: salaryForm.bank.accountHolder || fullName } }));
        } catch (err) {
          window.alert(`The employee was added, but the salary was not saved: ${err.message}
Open Payroll > Salary setup to finish it.`);
        }
      }
      setSalaryOn(false);
      setSalaryForm(emptySalary());
      setIsAddModalOpen(false);
      resetForm();
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingEmp) return;

    setEditError('');
    const res = await handleUpdateEmployee(editingEmp._id, editingEmp);
    if (res?.success) setEditingEmp(null);
    else setEditError(res?.error || 'Could not update the employee.');
  };

  return (
    <div className="min-h-screen bg-slate-50/60 pb-12">
      <EmployeeHeader activeTabName="directory" onNavigate={onNavigate} />

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-5">
        {/* Top Control Bar */}
        <div className="bg-white p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-3.5">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4.5 h-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, employee ID, phone, email..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium"
              />
            </div>

            {/* Department Filter */}
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Departments</option>
              {filterDepartments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {isSuper && (
              <button
                type="button"
                onClick={() => setManageDeptsOpen(true)}
                data-testid="dir-manage-depts"
                className="text-xs font-bold px-3 py-2.5 bg-white border border-slate-200 hover:border-emerald-300 hover:text-emerald-700 text-slate-700 rounded-xl cursor-pointer whitespace-nowrap"
              >
                Manage departments
              </button>
            )}

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              <option value="CURRENT">Active + On Leave</option>
              <option value="Active">Active Only</option>
              <option value="Inactive">Inactive</option>
              <option value="On Leave">On Leave</option>
            </select>
          </div>

          {/* Add Employee CTA */}
          <button data-perm="employees.create"
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm flex items-center gap-2 shadow-xs transition-colors shrink-0 cursor-pointer"
          >
            <Plus className="w-4.5 h-4.5" />
            <span>Add New Employee</span>
          </button>
        </div>

        {/* Employees Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-xs font-bold">
                  <th className="py-4 px-4.5">Employee Details</th>
                  <th className="py-4 px-4.5">Role & Dept</th>
                  <th className="py-4 px-4.5">Brand / Store</th>
                  <th className="py-4 px-4.5">Shift</th>
                  <th className="py-4 px-4.5">Joining Date</th>
                  <th className="py-4 px-4.5">Status</th>
                  <th className="py-4 px-4.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredEmployees.length > 0 ? (
                  filteredEmployees.map((emp) => (
                    <tr key={emp._id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Name & ID */}
                      <td className="py-4 px-4.5">
                        <div className="flex items-center gap-3.5">
                          <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
                            {emp.avatar ? (
                              <img
                                src={emp.avatar}
                                alt={emp.fullName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-sm font-bold text-slate-700">
                                {emp.fullName?.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="text-base font-bold text-slate-900 leading-snug">{emp.fullName}</div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60">
                                {emp.employeeId}
                              </span>
                              <span className="text-xs text-slate-500 font-medium">{emp.phone}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Designation & Department */}
                      <td className="py-4 px-4.5">
                        <div className="text-sm font-bold text-slate-800">{emp.designation}</div>
                        <div className="text-xs font-medium text-slate-500 mt-0.5">{emp.department}</div>
                        <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 bg-slate-100 rounded text-slate-600 uppercase tracking-wide">
                          {emp.employmentType}
                        </span>
                      </td>

                      {/* Brand & Store */}
                      <td className="py-4 px-4.5">
                        <div className="flex flex-wrap gap-1 items-center">
                          {(emp.brands?.length ? emp.brands : [{ brandId: emp.brandId, brandName: emp.brandName || emp.brandId }]).map((b) => {
                            const isPrimary = b.brandId === emp.brandId;
                            const multi = (emp.brands?.length || 1) > 1;
                            return (
                              <span
                                key={b.brandId}
                                className={`inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full ${isPrimary ? 'bg-slate-100 text-slate-800' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}
                              >
                                {b.brandName || b.brandId}{multi && isPrimary ? ' · Primary' : ''}
                              </span>
                            );
                          })}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 font-medium">{emp.storeName}</div>
                      </td>

                      {/* Shift */}
                      <td className="py-4 px-4.5">
                        <div className="text-sm text-slate-800 font-semibold">
                          {emp.shift?.name?.split('(')[0] || 'Standard'}
                        </div>
                        <div className="text-xs text-slate-500 font-mono mt-0.5">
                          {emp.shift?.startTime} - {emp.shift?.endTime}
                        </div>
                        {emp.secondShift?.startTime && (
                          <div className="text-xs text-slate-500 font-mono">
                            {emp.secondShift.startTime} - {emp.secondShift.endTime}
                          </div>
                        )}
                      </td>

                      {/* Joining Date */}
                      <td className="py-4 px-4.5 text-sm text-slate-700 font-medium">
                        {new Date(emp.joiningDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4.5">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold ${
                            emp.employmentStatus === 'Active'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : emp.employmentStatus === 'On Leave'
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {emp.employmentStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProfileEmp(emp)}
                            className="p-2 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 transition-colors cursor-pointer"
                            title="View Full Profile"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button data-perm="employees.edit"
                            type="button"
                            onClick={() => { setEditError(''); setEditingEmp(emp); }}
                            className="p-2 text-slate-500 hover:text-blue-700 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer"
                            title="Edit Employee"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button data-perm="employees.edit"
                            type="button"
                            onClick={() => handleToggleStatus(emp._id)}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                              emp.employmentStatus === 'Active'
                                ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={
                              emp.employmentStatus === 'Active' ? 'Deactivate' : 'Activate'
                            }
                          >
                            {emp.employmentStatus === 'Active' ? (
                              <UserX className="w-4 h-4" />
                            ) : (
                              <UserCheck className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            data-perm="employees.manage"
                            data-testid="emp-delete-btn"
                            type="button"
                            onClick={() => { setDeleteError(''); setDeleteReason(''); setDeleteTarget(emp); }}
                            className="p-2 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Delete Employee"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="py-14 text-center text-slate-400 text-sm font-medium">
                      No employees match the selected criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── CREATE EMPLOYEE MODAL ── */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="bg-slate-50 px-6 py-4.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Add New Employee</h3>
                <p className="text-sm text-slate-500 mt-0.5">
                  Assign staff to brand, store, shift and department
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3.5">
                <div className="col-span-2">
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Chandra"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="ramesh@brand.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">
                    Phone (10 digits) *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="98260XXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full text-sm font-mono px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">
                    Designation *
                  </label>
                  <input
                    type="text"
                    required
                    list="add-designation-options"
                    placeholder="e.g. Retail Associate"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium"
                  />
                  <datalist id="add-designation-options">
                    {addDesignationOptions.map((r) => <option key={r} value={r} />)}
                  </datalist>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wide m-0">
                      Department *
                    </label>
                    {isSuper && (
                      <button
                        type="button"
                        onClick={() => setManageDeptsOpen(true)}
                        data-testid="add-manage-depts"
                        className="text-[11px] font-bold text-emerald-700 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        + Manage
                      </button>
                    )}
                  </div>
                  <select
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    data-testid="add-department"
                    className="w-full text-sm font-semibold px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 bg-white"
                  >
                    {addDepartmentOptions.length === 0 ? (
                      <option value="">No departments — add one first</option>
                    ) : (
                      addDepartmentOptions.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">
                    Brand Assignment *
                  </label>
                  <select
                    data-testid="add-brand"
                    required
                    value={brandId}
                    disabled={Boolean(fixedBrand)}
                    onChange={(e) => setBrandId(e.target.value)}
                    className="w-full text-sm font-semibold px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 bg-white disabled:bg-slate-50"
                  >
                    <option value="">Choose a brand</option>
                    {brandsList
                      .filter((b) => b.id !== 'ALL')
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                  </select>
                  {fixedBrand && <p className="m-0 mt-1 text-xs text-slate-500">To use another brand, change it at the top of the panel.</p>}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">Shift</label>
                  <select
                    value={shiftName}
                    onChange={(e) => setShiftName(e.target.value)}
                    className="w-full text-sm font-semibold px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 bg-white"
                  >
                    {shifts.map((s) => (
                      <option key={s._id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Emergency Contact */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wide block">Emergency Contact</span>
                <div className="grid grid-cols-2 gap-3.5">
                  <input
                    type="text"
                    placeholder="Contact Person Name"
                    value={emgName}
                    onChange={(e) => setEmgName(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none font-medium"
                  />
                  <input
                    type="tel"
                    placeholder="Emergency Phone"
                    value={emgPhone}
                    onChange={(e) => setEmgPhone(e.target.value)}
                    className="w-full text-sm font-mono px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none"
                  />
                </div>
              </div>

              <SalarySection enabled={salaryOn} setEnabled={setSalaryOn} form={salaryForm} setForm={setSalaryForm} />

              <div className="pt-4 flex justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4.5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button data-perm="employees.create"
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-xs cursor-pointer"
                >
                  Save Employee Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── VIEW PROFILE MODAL ── */}
      {selectedProfileEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden border border-slate-100">
            <div className="p-6 bg-gradient-to-r from-slate-900 to-slate-800 text-white relative">
              <button
                type="button"
                onClick={() => setSelectedProfileEmp(null)}
                className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/20 overflow-hidden flex items-center justify-center shrink-0">
                  {selectedProfileEmp.avatar ? (
                    <img
                      src={selectedProfileEmp.avatar}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-white">
                      {selectedProfileEmp.fullName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="text-xl font-extrabold">{selectedProfileEmp.fullName}</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs font-mono text-emerald-400 font-bold bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/30">
                      {selectedProfileEmp.employeeId}
                    </span>
                    <span className="text-xs bg-white/20 px-2.5 py-0.5 rounded-full font-semibold">
                      {selectedProfileEmp.employmentStatus}
                    </span>
                  </div>
                  <p className="text-sm text-slate-300 mt-1 font-medium">
                    {selectedProfileEmp.designation} • {selectedProfileEmp.department}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3.5 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-slate-400 font-bold block text-xs uppercase tracking-wide">
                    Email
                  </span>
                  <span className="font-bold text-slate-800 text-sm mt-0.5 block">{selectedProfileEmp.email}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block text-xs uppercase tracking-wide">
                    Phone
                  </span>
                  <span className="font-mono font-bold text-slate-800 text-sm mt-0.5 block">
                    +91 {selectedProfileEmp.phone}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block text-xs uppercase tracking-wide">
                    Brand
                  </span>
                  <span className="font-bold text-slate-800 text-sm mt-0.5 block">{selectedProfileEmp.brandName}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block text-xs uppercase tracking-wide">
                    Shift
                  </span>
                  <span className="font-bold text-slate-800 text-sm mt-0.5 block">
                    {selectedProfileEmp.shift?.name?.split('(')[0]}
                  </span>
                </div>
              </div>

              {selectedProfileEmp.emergencyContact?.name && (
                <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200/70 space-y-1">
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wider block">
                    Emergency Contact
                  </span>
                  <div className="font-bold text-slate-900 text-sm">
                    {selectedProfileEmp.emergencyContact.name} (
                    {selectedProfileEmp.emergencyContact.relationship || 'Contact'})
                  </div>
                  <div className="font-mono text-slate-600 text-xs">
                    Phone: {selectedProfileEmp.emergencyContact.phone}
                  </div>
                </div>
              )}

              {(selectedProfileEmp.idProof?.documentUrl || selectedProfileEmp.additionalDocuments?.length > 0) && (() => {
                const docs = [
                  ...(selectedProfileEmp.idProof?.documentUrl ? [{ name: `${selectedProfileEmp.idProof.type || 'ID proof'} (ID proof)`, url: selectedProfileEmp.idProof.documentUrl }] : []),
                  ...(selectedProfileEmp.additionalDocuments || []).map((x) => ({ name: `${x.label || 'Document'} — ${x.name}`, url: x.url })),
                ];
                return (
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2" data-testid="dir-docs">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Documents</span>
                    <div className="flex flex-wrap gap-2">
                      {docs.map((d, i) => (
                        <button key={i} type="button" data-testid="dir-doc" onClick={() => setPreview({ files: docs, index: i })} className="text-xs font-bold text-emerald-700 bg-white border border-slate-200 hover:border-emerald-400 rounded-full px-3 py-1.5 cursor-pointer">{d.name}</button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedProfileEmp(null)}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT MODAL ── */}
      {editingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 border border-slate-100 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">
                Edit Employee: {editingEmp.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">Full Name</label>
                <input
                  type="text"
                  value={editingEmp.fullName}
                  onChange={(e) => setEditingEmp({ ...editingEmp, fullName: e.target.value })}
                  className="w-full px-3.5 py-2.5 border rounded-xl text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">Designation</label>
                  <input
                    type="text"
                    list="edit-designation-options"
                    value={editingEmp.designation}
                    onChange={(e) =>
                      setEditingEmp({ ...editingEmp, designation: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 border rounded-xl text-sm font-medium"
                  />
                  <datalist id="edit-designation-options">
                    {editDesignationOptions.map((r) => <option key={r} value={r} />)}
                  </datalist>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wide m-0">Department</label>
                    {isSuper && (
                      <button
                        type="button"
                        onClick={() => setManageDeptsOpen(true)}
                        className="text-[11px] font-bold text-emerald-700 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        + Manage
                      </button>
                    )}
                  </div>
                  <select
                    value={editingEmp.department}
                    onChange={(e) =>
                      setEditingEmp({ ...editingEmp, department: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 border rounded-xl bg-white text-sm font-semibold"
                  >
                    {editDepartmentOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {[['shift', 'Shift'], ['secondShift', 'Second shift (optional)']].map(([field, label]) => {
                // only the employee's own brand shifts and the ones shared by all brands
                const options = shifts.filter((x) => x.brandId === 'ALL' || x.brandId === editingEmp.brandId);
                const current = editingEmp[field] || {};
                const match = options.find((x) => x.name === current.name && x.startTime === current.startTime && x.endTime === current.endTime);
                const second = field === 'secondShift';
                return (
                  <div key={field}>
                    <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">{label}</label>
                    <select
                      aria-label={label}
                      value={match?._id || (second && !current.startTime ? 'none' : '')}
                      onChange={(e) => {
                        const x = options.find((o) => o._id === e.target.value);
                        if (x) setEditingEmp({ ...editingEmp, [field]: { id: x._id, name: x.name, startTime: x.startTime, endTime: x.endTime } });
                        else if (e.target.value === 'none') setEditingEmp({ ...editingEmp, [field]: { id: null, name: '', startTime: '', endTime: '' } });
                      }}
                      className="w-full px-3.5 py-2.5 border rounded-xl bg-white text-sm font-semibold"
                    >
                      {second && <option value="none">None (one shift only)</option>}
                      {!match && !(second && !current.startTime) && <option value="">{current.name || 'No shift'} (current)</option>}
                      {options.map((x) => (
                        <option key={x._id} value={x._id}>{x.name} ({x.startTime} - {x.endTime})</option>
                      ))}
                    </select>
                    {second && current.startTime && (
                      <p className="m-0 mt-1 text-xs text-slate-500">Late marks, automatic check-out and selfies follow these two timings for this employee.</p>
                    )}
                  </div>
                );
              })}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5 uppercase tracking-wide">Status</label>
                <select
                  value={editingEmp.employmentStatus}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, employmentStatus: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 border rounded-xl bg-white text-sm font-semibold"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="On Leave">On Leave</option>
                </select>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 flex items-center justify-between gap-3">
                <span className="text-xs text-emerald-900">Salary configuration (type, amount, payment frequency, overtime, deductions, bank/UPI)</span>
                <button data-perm="payroll.view" type="button" data-testid="dir-salary" onClick={() => setSalaryFor({ id: editingEmp._id, employeeId: editingEmp.employeeId, name: editingEmp.fullName, brandId: editingEmp.brandId })} className="px-3 py-1.5 text-xs font-bold bg-white border border-emerald-300 text-emerald-800 rounded-lg cursor-pointer">Open salary</button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-700">
                  Brands: <b>{(editingEmp.brands?.length ? editingEmp.brands.map((b) => b.brandName || b.brandId).join(', ') : (editingEmp.brandName || editingEmp.brandId))}</b>
                  {!isSuper && ' (only a Super Admin can change)'}
                </span>
                {isSuper && (
                  <div className="flex gap-2">
                    <button data-perm="employees.manage" type="button" data-testid="dir-manage-brands" onClick={() => { setManageBrandsFor(editingEmp); setEditingEmp(null); }} className="px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white border-0 rounded-lg cursor-pointer hover:bg-emerald-700">Manage brands</button>
                    <button data-perm="employees.manage" type="button" data-testid="dir-brand" onClick={() => { setBrandFor(editingEmp); setEditingEmp(null); }} className="px-3 py-1.5 text-xs font-bold bg-white border border-slate-300 text-slate-800 rounded-lg cursor-pointer">Move primary</button>
                  </div>
                )}
              </div>

              {editError && (
                <p role="alert" className="m-0 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{editError}</p>
              )}

              <div className="flex justify-end gap-2.5 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setEditingEmp(null)}
                  className="px-4.5 py-2.5 font-bold text-slate-600 hover:bg-slate-100 rounded-xl text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button data-perm="employees.edit"
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm shadow-xs cursor-pointer"
                >
                  Update Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {salaryFor && <SalaryConfigModal employee={salaryFor} brandId={salaryFor.brandId} onClose={() => setSalaryFor(null)} />}
      {brandFor && <ChangeBrandModal employee={brandFor} brands={brandsList} onClose={() => setBrandFor(null)} onDone={(text) => { setBrandFor(null); showAlert?.(text, 'success'); fetchEmployees?.(); }} />}
      {manageBrandsFor && <ManageBrandsModal employee={manageBrandsFor} brands={brandsList} onClose={() => setManageBrandsFor(null)} onDone={(text) => { setManageBrandsFor(null); showAlert?.(text, 'success'); fetchEmployees?.(); }} />}
      {manageDeptsOpen && (
        <ManageDepartmentsModal
          brands={brandsList}
          activeBrandId={activeBrandId}
          isSuper={isSuper}
          onClose={() => setManageDeptsOpen(false)}
          onChanged={async (createdName) => {
            await loadDepartments();
            fetchEmployees?.();
            if (createdName) {
              setDepartment(createdName);
              setEditingEmp((prev) => (prev ? { ...prev, department: createdName } : prev));
            }
          }}
        />
      )}
      {preview && <FilePreview files={preview.files} index={preview.index} onIndex={(i) => setPreview((q) => ({ ...q, index: i }))} onClose={() => setPreview(null)} />}

      {/* ── DELETE EMPLOYEE CONFIRMATION MODAL ── */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={(e) => { if (e.target === e.currentTarget && !deleteBusy) setDeleteTarget(null); }}
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-100">
            <div className="bg-rose-50 px-6 py-4 border-b border-rose-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 m-0">Delete Employee</h3>
                  <p className="text-xs text-rose-700 m-0">This action cannot be undone.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-100/60 cursor-pointer border-0 bg-transparent"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <p className="m-0 text-slate-700">
                Permanently delete <strong>{deleteTarget.fullName}</strong>{' '}
                {deleteTarget.employeeId ? <span className="font-mono text-xs text-slate-500">({deleteTarget.employeeId})</span> : null}?
              </p>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
                {deleteTarget.email && <p className="m-0"><strong>Email:</strong> {deleteTarget.email}</p>}
                {deleteTarget.phone && <p className="m-0"><strong>Phone:</strong> {deleteTarget.phone}</p>}
                {(deleteTarget.brandName || deleteTarget.brandId) && (
                  <p className="m-0"><strong>Primary Brand:</strong> {deleteTarget.brandName || deleteTarget.brandId}</p>
                )}
                <p className="m-0 pt-1 text-slate-500">
                  Their account will be removed and logged out immediately. Historical attendance, task, and payroll logs are preserved.
                </p>
              </div>
              <label className="block text-xs font-bold text-slate-700">
                Reason (optional)
                <input
                  type="text"
                  maxLength={300}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="e.g. Duplicate or test account"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-normal border border-slate-200 rounded-xl outline-none focus:border-rose-500"
                />
              </label>
              {deleteError && (
                <p className="m-0 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {deleteError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  data-testid="emp-delete-confirm"
                  onClick={async () => {
                    setDeleteBusy(true);
                    setDeleteError('');
                    const res = await handleDeleteEmployee(deleteTarget._id, deleteReason.trim());
                    setDeleteBusy(false);
                    if (res?.success) {
                      if (selectedProfileEmp?._id === deleteTarget._id) setSelectedProfileEmp(null);
                      setDeleteTarget(null);
                    } else {
                      setDeleteError(res?.message || 'Could not delete employee.');
                    }
                  }}
                  className="px-5 py-2 rounded-xl text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white border-0 cursor-pointer disabled:opacity-60"
                >
                  {deleteBusy ? 'Deleting…' : 'Delete Employee'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeDirectoryPage;
