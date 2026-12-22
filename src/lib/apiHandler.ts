import axios from "axios";
import toast from "react-hot-toast";
import { getAuthToken, setAuthToken, clearAuthToken } from "@/src/utils/authToken";
import { DEFAULT_API_URL, ERROR_GENERIC, ERROR_NETWORK } from "@/src/utils/constants";

const API_URL = process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

// Centralized axios instance for API requests
const apiInstance = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    "ngrok-skip-browser-warning": "true",
  },
  // withCredentials: true,
});

// Function to handle API requests
export const apiRequest = async (endpoint: string, method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH", data?: any, timeout?: number, responseType?: "json" | "blob" | "arraybuffer" | "text"): Promise<any> => {
  try {
    const token = getAuthToken();

    const isFormData = typeof FormData !== "undefined" && data instanceof FormData;

    const config: any = { ...(responseType ? { responseType } : {}),
      method,
      url: endpoint,
      data,
      // Falls back to the instance default (30s) when undefined.
      timeout,
      // withCredentials: true,
      headers: {
        ...(isFormData
          ? {}
          : { "Content-Type": "application/json" }),
        Authorization: token ? `Bearer ${token}` : undefined,
      },
    };

    const response = await apiInstance(config);
    return response.data;
  } catch (error) {
    const ax = error as any;
    if (ax.isAxiosError && ax.response) {
      // throw new Error(error.response.data.message || ERROR_GENERIC);
      throw error;
    } else {
      // No HTTP response reached the client (timeout, CORS, or unreachable host).
      // Log the real reason so it isn't masked by the generic message.
      console.error("apiRequest failed (no response):", ax?.code, ax?.message, endpoint);
      if (ax?.code === "ECONNABORTED") {
        throw new Error("Request timed out");
      }
      throw new Error(ERROR_NETWORK);
    }
  }
};

// Function for Servertime
export const serverTimeRequest = async () => {
  return apiRequest("/systime", "GET");
}

// Function for Servertime with Zone
export const serverTimeZoneRequest = async () => {
  return apiRequest("/systime/autozone", "GET");
}

// Function for logging in
export const loginRequest = async (login: string, password: string, rememberMe: boolean) => {
  const response = await apiRequest("/auth/login", "POST", {
    login: login,
    password: password,
    rememberMe,
  });

  if (response.token) {
    setAuthToken(response.token, rememberMe);
    if (rememberMe) {
      localStorage.setItem("user", JSON.stringify(response.user));
    } else {
      sessionStorage.setItem("user", JSON.stringify(response.user));
    }
  }

  return response;
};

// Function for logging out
export const logoutRequest = async () => {
  const token = getAuthToken();

  if (!token) {
    console.warn("No authentication token found, skipping logout API call.");
    performLogoutCleanup();
    return;
  }

  try {
    await apiRequest("/auth/logout", "POST");
  } catch (error) {
    toast.error("Logout failed");
  } finally {
    performLogoutCleanup();
  }
};

const performLogoutCleanup = () => {
  clearAuthToken();
  localStorage.removeItem("user");
  sessionStorage.removeItem("user");
};

// Hook for components that need to trigger logout (preserves timer state)
export const useLogoutWithTimerPreservation = () => {
  return {
    logout: logoutRequest,
    clearAuthDataOnly: performLogoutCleanup
  };
};

// Function for initiating forgot password
export const forgotPasswordRequest = async (login: string) => {
  return apiRequest("/auth/forgot-password", "POST", {
    login,
  });
};

// Function for resetting password
export const resetPasswordRequest = async (newPassword: string) => {
  const token = getAuthToken();

  if (!token) {
    throw new Error("No authentication token found.");
  }

  return apiRequest("/auth/reset-password", "POST", { newPassword });
};

// Function for changing password
export const changePasswordRequest = async (data: {
  oldPassword: string;
  newPassword: string;
}) => {
  return apiRequest("/auth/change-password", "PATCH", {
    oldPassword: data.oldPassword,
    newPassword: data.newPassword,
  });
};

// Function to fetch all countries
export const getAllCountries = async () => {
  return apiRequest("/countries/all", "GET");
};

// Function to add a new location
export const addLocationRequest = async (data: {
  location_id?: number;
  location_code: string;
  location_eng?: string;
  location_arb?: string;
  city?: string;
  region_name?: string;
  country_code?: string;
  geolocation?: string;
  radius?: number;
}) => {
  return apiRequest("/location/add", "POST", data);
};

// Function to edit a location by ID
export const editLocationRequest = async (data: {
  location_id?: number;
  location_code: string;

  city?: string;
  region_name?: string;
  country_code?: string;
  geolocation?: string;
  radius?: number;
}) => {
  return apiRequest(`/location/edit/${data.location_id}`, "PUT", data);
};

// Function to add a new citizenship
export const addCitizenshipRequest = async (data: {
  citizenship_id?: number;
  citizenship_code: string,
  citizenship_eng?: string,
  citizenship_arb?: string,
}) => {
  return apiRequest("/citizenship/add", "POST", data);
};

// Function to edit a citizenship by ID
export const editCitizenshipRequest = async (data: {
  citizenship_id?: number,
  citizenship_code: string,
  citizenship_eng?: string,
  citizenship_arb?: string,
}) => {
  return apiRequest(`/citizenship/edit/${data.citizenship_id}`, "PUT", data);
};

// Function to add a new designation
export const addDesignationRequest = async (data: {
  designation_id?: number;
  designation_code: string;
  designation_eng?: string;
  designation_arb?: string;
}) => {
  return apiRequest("/designation/add", "POST", data);
};

// Function to edit a designation by ID
export const editDesignationRequest = async (data: {
  designation_id: number;
  designation_code?: string;
  designation_eng?: string;
  designation_arb?: string;
}) => {
  const { designation_id, ...payload } = data;

  return apiRequest(`/designation/edit/${designation_id}`, "PUT", payload);
};

// Function to add a new grade
export const addGradeRequest = async (data: {
  grade_id?: number;
  grade_code: string;
  grade_eng?: string;
  grade_arb?: string;
  overtime_eligible_flag?: boolean;
}) => {
  return apiRequest("/grade/add", "POST", data);
};

// Function to edit a grade by ID
export const editGradeRequest = async (data: {
  grade_id: number;
  grade_code?: string;
  grade_eng?: string;
  grade_arb?: string;
  overtime_eligible_flag?: boolean;
}) => {
  const { grade_id, ...payload } = data;

  return apiRequest(`/grade/edit/${grade_id}`, "PUT", payload);
};

// Function to add a new organization type
export const addOrganizationTypeRequest = async (data: {
  organization_type_id?: number;
  org_type_level: number;
  organization_type_eng?: string;
  organization_type_arb?: string;
}) => {
  return apiRequest("/organizationType/add", "POST", data);
};

// Function to edit a organization type by ID
export const editOrganizationTypeRequest = async (data: {
  organization_type_id: number;
  org_type_level?: number;
  organization_type_eng?: string;
  organization_type_arb?: string;
}) => {
  const { organization_type_id, ...payload } = data;

  return apiRequest(`/organizationType/edit/${organization_type_id}`, "PUT", payload);
};

// Function to add a new organization type
export const addOrganizationRequest = async (data: {
  organization_id?: number;
  organization_type_id?: number;
  organization_code?: string;
  organization_eng?: string;
  organization_arb?: string;
}) => {
  return apiRequest("/organization/add", "POST", data);
};

// Function to edit a organization type by ID
export const editOrganizationRequest = async (data: {
  organization_id: number;
  organization_type_id?: number;
  organization_code?: string;
  organization_eng?: string;
  organization_arb?: string;
}) => {
  const { organization_id, ...payload } = data;

  return apiRequest(`/organization/edit/${organization_id}`, "PUT", payload);
};

// Function to fetch organization by Id
export const getOrganizationById = async (organization_id: number) => {
  return apiRequest(`/organization/get/${organization_id}`, "GET");
};

// Function to add a new organization type
export const addDepartmentRequest = async (data: {
  department_id?: number;
  department_code?: string;
  department_name_eng?: string;
  department_name_arb?: string;
}) => {
  return apiRequest("/department/add", "POST", data);
};

// Function to edit a organization type by ID
export const editDepartmentRequest = async (data: {
  department_id: number;
  department_code?: string;
  department_name_eng?: string;
  department_name_arb?: string;
}) => {
  const { department_id, ...payload } = data;

  return apiRequest(`/department/edit/${department_id}`, "PUT", payload);
};

// Function to add a new designation
export const addEmployeeTypeRequest = async (data: {
  employee_type_id?: number;
  employee_type_code: string;
  employee_type_eng?: string;
  employee_type_arb?: string;
}) => {
  return apiRequest("/employeeType/add", "POST", data);
};

// Function to edit a designation by ID
export const editEmployeeTypeRequest = async (data: {
  employee_type_id: number;
  employee_type_code?: string;
  employee_type_eng?: string;
  employee_type_arb?: string;
}) => {
  const { employee_type_id, ...payload } = data;

  return apiRequest(`/employeeType/edit/${employee_type_id}`, "PUT", payload);
};

// Function to add a new employee group
export const addEmployeeGroupRequest = async (data: {
  employee_group_id?: number;
  group_code: string;
  group_name_eng?: string;
  group_name_arb?: string;
  schedule_flag?: boolean;
  reporting_group_flag?: boolean;
}) => {
  return apiRequest("/employeeGroup/add", "POST", data);
};

// Function to edit a employee group by ID
export const editEmployeeGroupRequest = async (data: {
  employee_group_id: number;
  group_code?: string;
  group_name_eng?: string;
  group_name_arb?: string;
  schedule_flag?: boolean;
  reporting_group_flag?: boolean;
}) => {
  const { employee_group_id, ...payload } = data;

  return apiRequest(`/employeeGroup/edit/${employee_group_id}`, "PUT", payload);
};

// Function to fetch employee group by employee ID
export const getEmployeeGroupByEmployeeId = async (employee_id: number) => {
  return apiRequest(`/employeeGroup/get/${employee_id}`, "GET");
};

// Function to add a new employee group member
export const addEmployeeGroupMemberRequest = async (data: {
  employee_group_id?: number;
  employee_id?: number;
  active_flag?: boolean;
}) => {
  return apiRequest("/employeeGroupMember/add", "POST", data);
};

// Function to fetch members of a group by employee_group_id
export const getEmployeeGroupMembersByGroupId = async (employee_group_id: number) => {
  return apiRequest(`/employeeGroupMember/byGroup/${employee_group_id}`, "GET");
};

// Function to add a new employee
export const addEmployeeRequest = async (data: {
  employee_id?: number;
  emp_no: string;
  firstname_eng?: string;
  lastname_eng?: string;
  firstname_arb?: string;
  lastname_arb?: string;
  [key: string]: any;
}) => {
  return apiRequest("/employee/add", "POST", data);
};

// Function to edit a employee by ID
export const editEmployeeRequest = async (data: {
  employee_id: number;
  emp_no?: string;
  firstname_eng?: string;
  lastname_eng?: string;
  firstname_arb?: string;
  lastname_arb?: string;
  [key: string]: any;
}) => {
  const { employee_id, ...payload } = data;

  return apiRequest(`/employee/edit/${employee_id}`, "PUT", payload);
};

// Function to fetch employee by Id
export const getEmployeeByID = async (employee_id: number) => {
  return apiRequest(`/employee/get/${employee_id}`, "GET");
};

// Function to get a employees who is manager
export async function getManagerEmployees() {
  return apiRequest("/employee/all?manager_flag=true&limit=1000&offset=1", "GET");
}

// Function to add a new user creditnals
export const addSecUserRequest = async (data: {
  employee_id: number;
  login: string;
  password: string;
  access_control_panel?: boolean;
  app_type?: "ontime" | "fieldtrack";
}) => {
  return apiRequest("/secuser/add", "POST", data);
};

// Function to edit a sec user (used for license toggle, password update, etc.)
export const editSecUserRequest = async (data: {
  user_id: number;
  [key: string]: any;
}) => {
  const { user_id, ...payload } = data;
  return apiRequest(`/secuser/edit/${user_id}`, "PUT", payload);
};

// Function to reset a Spark user's password via forgot-password flow
// Sends a new generated password to the user's email and returns it
export const sparkForgotPasswordRequest = async (login: string) => {
  return apiRequest("/auth/spark/forgot-password", "POST", { login });
};

export const adminResetPasswordRequest = async (login: string) => {
  return apiRequest("/auth/admin/reset-password", "POST", { login });
};

// Function to fetch secuser by Id
export const getSecUserByUserId = async (user_id: number) => {
  return apiRequest(`/secuser/get/${user_id}`, "GET");
};

// Function to get a user by its employee_id
export const getSecUserByEmployeeId = async (employee_id: number) => {
  return apiRequest(`/secuser/get-by-emp-id/${employee_id}`, "GET");
};

export const searchEmployees = async (searchTerm: string) => {
  return apiRequest(`/employee/search?search=${encodeURIComponent(searchTerm)}`, "GET");
};

// Function to add a new ramadan schedule
export const addRamadanScheduleRequest = async (data: {
  ramadan_id?: number;
  ramadan_name_eng?: string;
  ramadan_name_arb?: string;
  remarks?: string;
  from_date?: string;
  to_date?: string;
}) => {
  return apiRequest("/ramadan/add", "POST", data);
};

// Function to edit ramadan schedule
export const editRamadanScheduleRequest = async (data: {
  ramadan_id: number;
  ramadan_name_eng?: string;
  ramadan_name_arb?: string;
  remarks?: string;
  from_date?: string;
  to_date?: string;
}) => {
  return apiRequest(`/ramadan/edit/${data.ramadan_id}`, "PUT", data);
};

// Function to add a new ramadan schedule
export const addHolidayScheduleRequest = async (data: {
  holiday_id?: number;
  holiday_eng?: string;
  holiday_arb?: string;
  remarks?: string;
  from_date?: string;
  to_date?: string;
  recurring_flag?: boolean;
  public_holiday_flag?: boolean;
}) => {
  return apiRequest("/holiday/add", "POST", data);
};

// Function to edit holiday schedule
export const editHolidayScheduleRequest = async (data: {
  holiday_id: number;
  holiday_eng?: string;
  holiday_arb?: string;
  remarks?: string;
  from_date?: string;
  to_date?: string;
  recurring_flag?: boolean;
  public_holiday_flag?: boolean;
}) => {
  return apiRequest(`/holiday/edit/${data.holiday_id}`, "PUT", data);
};

// Function to add a new schedule
export const addScheduleRequest = async (data: {
  schedule_id?: number;
  schedule_code: string;
  organization_id: number;
  [key: string]: any;
}) => {
  return apiRequest("/schedule/add", "POST", data);
};

// Function to edit a schedule by ID
export const editScheduleRequest = async (data: {
  schedule_id: number;
  schedule_code?: string;
  organization_id: number;
  [key: string]: any;
}) => {
  const { schedule_id, ...payload } = data;

  return apiRequest(`/schedule/edit/${schedule_id}`, "PUT", payload);
};

// Function to get a schedules by ID
export async function getScheduleByID(schedule_id: number) {
  return apiRequest(`/schedule/get/${schedule_id}`, "GET");
}

// Function to get a schedules by organization ID
export async function getScheduleByOrganization(organization_id: number) {
  return apiRequest(`/schedule/organization/${organization_id}`, "GET");
}

// Function to add a new weekly schedule
export const addOrgScheduleRequest = async (data: {
  organization_schedule_id?: number;
  organization_id: number;
  from_date: string;
  to_date?: string;
  [key: string]: any;
}) => {
  return apiRequest("/organizationSchedule/add", "POST", data);
};

// Function to edit a weekly schedule by ID
export const editOrgScheduleRequest = async (data: {
  organization_schedule_id: number;
  organization_id?: number;
  from_date?: string;
  to_date?: string;
  [key: string]: any;
}) => {
  const { organization_schedule_id, ...payload } = data;

  return apiRequest(`/organizationSchedule/edit/${organization_schedule_id}`, "PUT", payload);
};

// Function to get a schedules by ID
export async function getOrgScheduleByID(id: number) {
  return apiRequest(`/organizationSchedule/get/${id}`, "GET");
};

// Function to get a schedules by organization ID
export async function getScheduleByEmployee(employee_id: number) {
  return apiRequest(`/schedule/employee/${employee_id}`, "GET");
}

// Function to add a new weekly schedule
export const addEmpScheduleRequest = async (data: {
  employee_schedule_id?: number;
  employee_id: number;
  from_date: string;
  to_date?: string;
  [key: string]: any;
}) => {
  return apiRequest("/employeeSchedule/add", "POST", data);
};

// Function to edit a weekly schedule by ID
export const editEmpScheduleRequest = async (data: {
  employee_schedule_id: number;
  employee_id?: number;
  from_date?: string;
  to_date?: string;
  [key: string]: any;
}) => {
  const { employee_schedule_id, ...payload } = data;

  return apiRequest(`/employeeSchedule/edit/${employee_schedule_id}`, "PUT", payload);
};

// Function to get a schedules by ID
export async function getEmpScheduleByID(id: number) {
  return apiRequest(`/employeeSchedule/get/${id}`, "GET");
};


// Function to add a new workflow type
export const addWorkflowTypeRequest = async (data: {
  workflow_id?: number;
  workflow_code: string;
  workflow_name_eng?: string;
  workflow_name_arb?: string;
  workflow_category_eng?: string;
  workflow_category_arb?: string;
}) => {
  return apiRequest("/workflowType/add", "POST", data);
};

// Function to edit a workflow type
export const editWorkflowTypeRequest = async (data: {
  workflow_id: number;
  workflow_code?: string;
  workflow_name_eng?: string;
  workflow_name_arb?: string;
  workflow_category_eng?: string;
  workflow_category_arb?: string;
}) => {
  const { workflow_id, ...payload } = data;

  return apiRequest(`/workflowType/edit/${workflow_id}`, "PUT", payload);
};

// Function to add a new workflow type step
export const addWorkflowTypeStepRequest = async (data: {
  workflow_steps_id?: number;
  workflow_id?: number;
  step_order: number;
  step_eng?: string;
  step_arb?: string;
  role_id?: number;
  is_final_step?: boolean;
}) => {
  return apiRequest("/workflowTypeStep/add", "POST", data);
};

// Function to edit a workflow type step
export const editWorkflowTypeStepRequest = async (data: {
  workflow_steps_id?: number;
  workflow_id?: number;
  step_order: number;
  step_eng?: string;
  step_arb?: string;
  role_id?: number;
  is_final_step?: boolean;
}) => {
  const { workflow_steps_id, ...payload } = data;

  return apiRequest(`/workflowTypeStep/edit/${workflow_steps_id}`, "PUT", payload);
};

// Function to add a new permission type
export const addPermissionTypeRequest = async (data: {
  permission_type_id?: number;
  permission_type_code: string;
  permission_type_eng: string;
  permission_type_arb: string;
  group_apply_flag: boolean;
  status_flag: boolean;
  [key: string]: any;
}) => {
  return apiRequest("/permissionType/add", "POST", data);
};

// Function to edit a permission type
export const editPermissionTypeRequest = async (data: {
  permission_type_id: number;
  permission_type_code?: string;
  permission_type_eng?: string;
  permission_type_arb?: string;
  group_apply_flag?: boolean;
  status_flag?: boolean;
  [key: string]: any;
}) => {
  const { permission_type_id, ...payload } = data;

  return apiRequest(`/permissionType/edit/${permission_type_id}`, "PUT", payload);
};

// Function to add a new permission application
export const addShortPermissionRequest = async (data: {
  short_permission_id?: number;
  permission_type_id: number;
  employee_id: number;
  remarks?: string;
  from_date?: string;
  to_date?: string;
  from_time?: string;
  to_time?: string;
  perm_minutes?: number;
}) => {
  return apiRequest("/employeeShortPermission/add", "POST", data);
};

// Function to edit a permission application
export const editShortPermissionRequest = async (data: {
  short_permission_id: number;
  permission_type_id?: number;
  employee_id?: number;
  remarks?: string;
  from_date?: string;
  to_date?: string;
  from_time?: string;
  to_time?: string;
  perm_minutes?: number;
}) => {
  const { short_permission_id, ...payload } = data;

  return apiRequest(`/employeeShortPermission/edit/${short_permission_id}`, "PUT", payload);
};

// Function to get pending permissions
export const getPendingPermission = async () => {
  return apiRequest('/employeeShortPermission/team/all?pending=true', "GET");
};

// Function to approve or reject permissions
export const approvePermissionRequest = async (data: {
  short_permission_id?: number;
  approve_reject_flag: number;
}) => {
  const { short_permission_id, ...payload } = data;

  return apiRequest(`/employeeShortPermission/approve/${short_permission_id}`, "PUT", payload);
};

// Function to fetch permission for a specific employee
export const getPermissionByEmployeeId = async (data: {
  employee_id?: number;
}) => {
  const { employee_id } = data;
  return apiRequest(`/employeeShortPermission/byemployee/${employee_id}`, "GET");
}

// Function to add a new leave type
export const addLeaveTypeRequest = async (data: {
  leave_type_id?: number;
  leave_type_code: string;
  leave_type_eng: string;
  leave_type_arb: string;
  status_flag: boolean;
  [key: string]: any;
}) => {
  return apiRequest("/leaveType/add", "POST", data);
};

// Function to edit a leave type
export const editLeaveTypeRequest = async (data: {
  leave_type_id: number;
  leave_type_code?: string;
  leave_type_eng?: string;
  leave_type_arb?: string;
  status_flag?: boolean;
  [key: string]: any;
}) => {
  const { leave_type_id, ...payload } = data;

  return apiRequest(`/leaveType/edit/${leave_type_id}`, "PUT", payload);
};

// Function to add a new leave
export const addLeaveRequest = async (form: {
  employee_leave_id?: number;
  leave_type_id: number;
  employee_id: number;
  from_date: string;
  to_date: string;
  [key: string]: any;
}) => {
  const formData = new FormData();

  for (const key in form) {
    const value = form[key];

    if (value !== undefined && value !== null) {
      // Handle files safely if needed
      if (value instanceof File || value instanceof Blob) {
        formData.append(key, value);
      } else {
        formData.append(key, String(value));
      }
    }
  }

  return apiRequest("/employeeLeave/add", "POST", formData);
};
// Function to update a leave application
export const editLeaveRequest = async (form: {
  employee_leave_id: number;
  leave_type_id?: number;
  employee_id?: number;
  from_date?: string;
  to_date?: string;
  [key: string]: any;
}) => {
  const { employee_leave_id, ...payload } = form;

  const formData = new FormData();

  for (const key in payload) {
    const value = payload[key];

    if (value !== undefined && value !== null) {
      // Handle files safely if needed
      if (value instanceof File || value instanceof Blob) {
        formData.append(key, value);
      } else {
        formData.append(key, String(value));
      }
    }
  }

  return apiRequest(`/employeeLeave/edit/${employee_leave_id}`, "PUT", formData);
};

// Function to get pending permissions
export const getPendingLeave = async () => {
  return apiRequest('/employeeLeave/pending', "GET");
};

// Function to approve or reject permissions
export const approveLeaveRequest = async (data: {
  employee_leave_id?: number;
  approve_reject_flag: number;
}) => {
  const { employee_leave_id, ...payload } = data;

  return apiRequest(`/employeeLeave/approve/${employee_leave_id}`, "PUT", payload);
};

// Function to add new a transaction
export const addEventTransaction = async (data: {
  transaction_id?: number;
  employee_id: number;
  transaction_time: string;
  reason: string;
  user_entry_flag: boolean;
  [key: string]: any;
}) => {
  return apiRequest("/employeeEventTransaction/add", "POST", data);
}

// Function to fetch event transaction of specfic employee
export const getEmployeeTransactionById = async (data: {
  employee_id?: number;
}) => {
  const { employee_id } = data;

  return apiRequest(`/employeeEventTransaction/employee/${employee_id}`, "GET");
};

// Function to get last transaction details
export const getLastTransaction = async () => {
  return apiRequest(`/employeeEventTransaction/mylastTransaction`, "POST");
};

// Function to get the logged-in employee's punches for today (UAE date, times as stored)
export const getMyTodayTransactions = async () => {
  return apiRequest(`/employeeEventTransaction/mytoday`, "GET");
};

// Function to fetch today's status of specfic employee
export const getTodayStatus = async () => {
  return apiRequest(`/employeeEventTransaction/todayStatus`, "GET");
};

// Function to fetch all roles
export const getAllRoles = async () => {
  return apiRequest("/secRole/all", "GET");
};

//Function to add a new Role
export const addRoleRequest = async (data: {
  role_id?: number;
  role_name: string;
  editable_flag?: boolean;
}) => {
  return apiRequest("/secRole/add", "POST", data);
}

//Function to add a new Role
export const editRoleRequest = async (data: {
  role_id?: number;
  role_name?: string;
  editable_flag?: boolean;
}) => {
  const { role_id, ...payload } = data;

  return apiRequest(`/secRole/edit/${role_id}`, "PUT", payload);
}

// Function to add a new role privilege
export const addRolePrivilegeRequest = async (data: {
  role_id?: number;
  sub_module_id: number;
  scope?: string;
  access_flag?: boolean;
  view_flag?: boolean;
  create_flag?: boolean;
  edit_flag?: boolean;
  delete_flag?: boolean;
}) => {
  return apiRequest("/secRolePrivilege/add", "POST", data);
}

// Function to update a role privilege
export const editRolePrivilegeRequest = async (data: {
  role_privilege_id?: number;
  role_id?: number;
  sub_module_id?: number;
  scope?: string;
  access_flag?: boolean;
  view_flag?: boolean;
  create_flag?: boolean;
  edit_flag?: boolean;
  delete_flag?: boolean;
}) => {
  const { role_privilege_id, ...payload } = data;

  return apiRequest(`/secRolePrivilege/edit/${role_privilege_id}`, "PUT", payload);
}

// Function to add a new role privilege
export const addRoleTabPrivilegeRequest = async (data: {
  role_id?: number;
  tab_id: number;
  sub_module_id: number;
  access_flag?: boolean;
  view_flag?: boolean;
  create_flag?: boolean;
  edit_flag?: boolean;
  delete_flag?: boolean;
}) => {
  return apiRequest("/secRoleTabPrivilege/add", "POST", data);
}

// Function to update a role privilege
export const editRoleTabPrivilegeRequest = async (data: {
  role_tab_privilege_id?: number;
  role_id?: number;
  tab_id?: number;
  sub_module_id?: number;
  access_flag?: boolean;
  view_flag?: boolean;
  create_flag?: boolean;
  edit_flag?: boolean;
  delete_flag?: boolean;
}) => {
  const { role_tab_privilege_id, ...payload } = data;

  return apiRequest(`/secRoleTabPrivilege/edit/${role_tab_privilege_id}`, "PUT", payload);
}

// Function to add a new privilege
export const addPrivilegeRequest = async (data: {
  privilege_name?: string;
  module_id: number;
}) => {
  return apiRequest("/secPrivilege/add", "POST", data);
}

// Function to delete a privilege
export const deletePrivilegeRequest = async (privilege_id: number) => {
  return apiRequest(`/secPrivilege/delete/${privilege_id}`, "DELETE");
};

// Function to add new a user to role
export const addRoletoUser = async (data: {
  user_id: number;
  role_id: number;
}) => {
  return apiRequest("/secUserRole/add", "POST", data);
}

// Function to update a user to role
export const editRoletoUser = async (data: {
  user_role_id?: number;
  user_id?: number;
  role_id?: number;
}) => {
  const { user_role_id, ...payload } = data;

  return apiRequest(`/secUserRole/edit/${user_role_id}`, "PUT", payload);
}

// Function to create or update a user to role
export const addOrUpdateUserRole = async (data: {
  user_id: number[];
  role_id: number;
}) => {
  return apiRequest(`/secUserRole/update-roles`, "PATCH", data);
}

// Function to fetch reports of specfic employee
export const getReportByEmployeeId = async (data: {
  employee_id?: number;
}) => {
  const { employee_id } = data;

  return apiRequest(`/report/employee/${employee_id}`, "GET");
};

// Function to add a new device
export const addDeviceRequest = async (data: {
  device_id?: number;
  device_no: string;
  device_name: string;
  device_status?: boolean;
}) => {
  return apiRequest("/device/add", "POST", data);
};

// Function to edit a device by ID
export const editDeviceRequest = async (data: {
  device_id: number;
  device_no: string;
  device_name: string;
  device_status?: boolean;
}) => {
  const { device_id, ...payload } = data;

  return apiRequest(`/device/edit/${device_id}`, "PUT", payload);
};

// Function to add a new app setting
export const addAppSettingRequest = async (data: {
  app_setting_id: number;
  version_name: string;
  value: string;
  descr: string;
  tab_no: number;
  deleted?: boolean;
}) => {
  return apiRequest("/appSetting/add", "POST", data);
};

// Function to edit an app setting by ID
export const editAppSettingRequest = async (data: {
  app_setting_id: number;
  version_name?: string;
  value?: string;
  descr?: string;
  tab_no?: number;
  deleted?: boolean;
}) => {
  const { app_setting_id, ...payload } = data;

  return apiRequest(`/appSetting/edit/${app_setting_id}`, "PUT", payload);
};

// Function to add a new db setting
export const addDBSettingRequest = async (data: {
  db_settings_id?: number;
  db_databasetype: string;
  db_databasename: string;
  db_host_name: string;
  db_port_no: string;
  db_username: string;
  db_password: string;
  em_encryption: string;
  connect_db_flag: boolean;
}) => {
  return apiRequest("/dbSetting/add", "POST", data);
};

// Function to edit an db setting by ID
export const editDBSettingRequest = async (data: {
  db_settings_id: number;
  db_databasetype: string;
  db_databasename: string;
  db_host_name: string;
  db_port_no: string;
  db_username: string;
  db_password: string;
  em_encryption: string;
  connect_db_flag: boolean;
}) => {
  const { db_settings_id, ...payload } = data;

  return apiRequest(`/dbSetting/edit/${db_settings_id}`, "PUT", payload);
};


// Function to add a new email setting
export const addEmailSettingRequest = async (data: {
  em_id?: number;
  em_smtp_name: string;
  em_smtp_password: string;
  em_host_name: string;
  em_port_no: string;
  em_from_email: string;
  em_encryption: string;
  em_active_smtp_flag: boolean;
  created_id: number;
  last_updated_id: number;
}) => {
  return apiRequest("/emailSetting/add", "POST", data);
};

// Function to edit an email setting by ID
export const editEmailSettingRequest = async (data: {
  em_id: number;
  em_smtp_name: string;
  em_smtp_password: string;
  em_host_name: string;
  em_port_no: string;
  em_from_email: string;
  em_encryption: string;
  em_active_smtp_flag: boolean;
  created_id?: number;
  last_updated_id: number;
}) => {
  const { em_id, ...payload } = data;

  return apiRequest(`/emailSetting/edit/${em_id}`, "PUT", payload);
};

// Function to send a test email
export const sendTestEmailRequest = async (data: {
  to: string;
  subject: string;
  body: string;
  cc?: string;
  bcc?: string;
}) => {
  return apiRequest(`/emailSetting/test`, "POST", data);
};

// Function to get all monthly schedules
export const getAllMonthlySchedules = async () => {
  return apiRequest("/employeeMonthlyRoster/all", "GET");
};

// Function to filter monthlyschedule
export const filterMonthlyScheduleRequest = async (data: {
  organization_id: number;
  month: number;
  year: number;
  day?: number;
  employee_id?: number;
  manager_id?: number;
  employee_group_id?: number;
  schedule_id?: number;
  finalize_flag?: boolean;
}) => {
  return apiRequest("/employeeMonthlyRoster/filter", "POST", data);
};

// Function to add an monthly roster by ID
export const addMonthlyScheduleRequest = async (data: {
  schedule_roster_id?: number;
  employee_id: number;
  from_date?: string;
  to_date?: string;
  version_no?: number
  finalize_flag?: boolean;
  manager_id?: number;
  [key: string]: any;
}) => {
  return apiRequest("/employeeMonthlyRoster/add", "POST", data);
};


// Function to edit an monthly roster by ID
export const editMonthlyScheduleRequest = async (data: {
  schedule_roster_id: number;
  [key: string]: any;
}) => {
  const { schedule_roster_id, ...payload } = data;

  return apiRequest(`/employeeMonthlyRoster/edit/${schedule_roster_id}`, "PUT", payload);
};

// Function to Finalize an monthly roster by ID
export const finalizeMonthlyScheduleRequest = async (data: {
  schedule_roster_id: number;
}) => {
  const { schedule_roster_id, ...payload } = data;

  return apiRequest(`/employeeMonthlyRoster/finalize/${schedule_roster_id}`, "PATCH", payload);
};

// Function to import monthly roster from file
export const importMonthlyScheduleRequest = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);

  return apiRequest("/employeeMonthlyRoster/import", "POST", formData);
};

// Function to export monthly roster to file
export const exportMonthlyScheduleRequest = async (
  filterData: any = null,
  selectedIds: number[] = []
) => {
  const body: any = {};

  if (selectedIds && selectedIds.length > 0) {
    body.ids = selectedIds;
  } else if (filterData) {
    if (filterData.organization_id) body.organization_id = filterData.organization_id;
    if (filterData.month) body.month = filterData.month;
    if (filterData.year) body.year = filterData.year;
    if (filterData.day) body.day = filterData.day;
    if (filterData.employee_id) body.employee_id = filterData.employee_id;
    if (filterData.employee_group_id) body.employee_group_id = filterData.employee_group_id;
    if (filterData.manager_id) body.manager_id = filterData.manager_id;
    if (filterData.schedule_id) body.schedule_id = filterData.schedule_id;
    if (filterData.finalize_flag !== undefined) body.finalize_flag = filterData.finalize_flag;
  }

  const token = getAuthToken();
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://wfm.khidmah.com:5000';

  const response = await fetch(`${API_URL}/employeeMonthlyRoster/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': token ? `Bearer ${token}` : '',
      'ngrok-skip-browser-warning': 'true',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Export failed: ${response.status} - ${errorText}`);
  }

  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `employee_monthly_rosters_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);

  return { success: true };
};

// Funtions for manual punches
export const addManualPunchRequest = async (data: {
  employee_id: number;
  transaction_time: string;
  Emp_Missing_Movements_Id: number;
  reason: string;
  remarks?: string;
  transaction_status?: string;
  attachment: File;
}) => {
  const formData = new FormData();
  formData.append("employee_id", String(data.employee_id));
  formData.append("transaction_time", data.transaction_time);
  formData.append("Emp_Missing_Movements_Id", String(data.Emp_Missing_Movements_Id));
  formData.append("reason", data.reason);
  if (data.remarks) formData.append("remarks", data.remarks);
  if (data.transaction_status) formData.append("transaction_status", data.transaction_status);
  formData.append("attachment", data.attachment);
  return apiRequest("/employeeManualTransaction/add", "POST", formData);
};


export const editManualPunchRequest = async (data: {
  employee_manual_transaction_id: number;
  transaction_time: string;
  reason: string;
  remarks?: string;
  attachment?: File;
}) => {
  const formData = new FormData();
  formData.append("transaction_time", data.transaction_time);
  formData.append("reason", data.reason);
  if (data.remarks) formData.append("remarks", data.remarks);
  if (data.attachment) formData.append("attachment", data.attachment);
  return apiRequest(`/employeeManualTransaction/edit/${data.employee_manual_transaction_id}`, "PUT", formData);
};

export const approveManualPunchRequest = async (data: {
  employee_manual_transaction_id: number;
  employee_id: number;
  transaction_time: string;
  reason: string;
  remarks?: string;
}) => {
  const payload = {
    employee_id: data.employee_id,
    transaction_time: data.transaction_time,
    employee_manual_transaction_id: data.employee_manual_transaction_id,
    reason: data.reason,
    remarks: data.remarks || "",
  };

  return apiRequest(
    `/employeeManualTransaction/approve?id=${data.employee_manual_transaction_id}`,
    "PUT",
    payload
  );
};

export const rejectManualPunchRequest = async (data: {
  employee_manual_transaction_id: number;
  employee_id: number;
  transaction_time: string;
  reason: string;
  remarks?: string;
}) => {
  const payload = {
    employee_id: data.employee_id,
    transaction_time: data.transaction_time,
    employee_manual_transaction_id: data.employee_manual_transaction_id,
    reason: data.reason,
    remarks: data.remarks || "",
  };

  return apiRequest(
    `/employeeManualTransaction/reject?id=${data.employee_manual_transaction_id}`,
    "PUT",
    payload
  );
};

export const groupApproveTransactionsRequest = async (data: {
  transaction_time: string;
  reason: string;
  remarks: string;
}) => {
  return apiRequest("/employeeManualTransaction/groupApproveTransactions", "PUT", data);
};

// Function for group approve transactions by employee IDs (with attachment)
export const groupApproveByEmployeeIdsRequest = async (data: {
  reason: string;                // "IN" | "OUT" | "BOTH"
  transaction_time?: string;     // ISO — for IN and OUT (original format)
  transaction_time_in?: string;  // ISO — for BOTH only
  transaction_time_out?: string; // ISO — for BOTH only
  remarks: string;               // mandatory
  employeeIds?: number[];
  employeeTypeIds?: number[];
  department_id?: number;
  cost_code?: string;
  attachment: File;
}) => {
  const formData = new FormData();

  formData.append("reason", data.reason);
  if (data.remarks)              formData.append("remarks",              data.remarks);
  if (data.transaction_time)     formData.append("transaction_time",     data.transaction_time);
  if (data.transaction_time_in)  formData.append("transaction_time_in",  data.transaction_time_in);
  if (data.transaction_time_out) formData.append("transaction_time_out", data.transaction_time_out);
  if (data.department_id)        formData.append("department_id",        String(data.department_id));
  if (data.cost_code)            formData.append("cost_code",            data.cost_code);

  // Pass as comma-separated string — backend parseNumberArray handles "1,2,3"
  if (data.employeeIds && data.employeeIds.length > 0) {
    formData.append("employeeIds", data.employeeIds.join(","));
  }
  if (data.employeeTypeIds && data.employeeTypeIds.length > 0) {
    formData.append("employeeTypeIds", data.employeeTypeIds.join(","));
  }

  formData.append("attachment", data.attachment);

  return apiRequest(
    "/employeeManualTransaction/groupApproveByEmployeeIds",
    "PUT",
    formData
  );
};

// Function to download uploaded files
export const downloadUploadedFile = async (filePath: string) => {
  const token = getAuthToken();
  const API_URL = process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

  if (!token) {
    throw new Error('Authentication token not found');
  }

  const response = await fetch(`${API_URL}${filePath}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
      'ngrok-skip-browser-warning': 'true',
    },
  });

  if (!response.ok) {
    throw new Error('Failed to download file');
  }

  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;

  // Extract filename from path
  const fileName = filePath.split('/').pop() || 'download';
  link.download = fileName;

  document.body.appendChild(link);
  link.click();

  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);

  return { success: true, fileName };
};

// Function to fetch all departments
export const getAllDepartments = async () => {
  return apiRequest("/department/all?offset=1&limit=1000", "GET");
};

// Function to fetch all cost centers
export const getAllCostCenters = async () => {
  return apiRequest("/employee/costcenters", "GET");
};

export const getAllCostCodes = async () => {
  return apiRequest("/employee/costcode", "GET");
};

// Function to approve manual transaction by ID
export const approveManualTransaction = async (employee_manual_transaction_id: number) => {
  return apiRequest(
    `/employeeManualTransaction/approve?id=${employee_manual_transaction_id}`,
    "PUT"
  );
};

// Function to reject manual transaction by ID
export const rejectManualTransaction = async (employee_manual_transaction_id: number) => {
  return apiRequest(
    `/employeeManualTransaction/reject?id=${employee_manual_transaction_id}`,
    "PUT"
  );
};

// Function to activate a license with a key
export const licenseActivateRequest = async (licenseId: number, licenseKey: string) => {
  return apiRequest(`/license/activate/${licenseId}`, "PATCH", { license_key: licenseKey });
};

// Function to toggle license enabled/disabled status
export const licenseToggleRequest = async (licenseId: number, isEnabled: boolean) => {
  return apiRequest(`/license/toggle/${licenseId}`, "PATCH", { is_enabled: isEnabled });
};

// Function to fetch license(s) for a specific user
export const getLicenseByUserId = async (user_id: number, isAdLicense?: boolean) => {
  const prefix = isAdLicense ? "ad-license" : "license";
  return apiRequest(`/${prefix}/getbyuserid/${user_id}`, "GET");
};

export const getAllBusinessUnits = async () => {
  return apiRequest("/business-unit/all", "GET");
};
export const getAllCostCentersMaster = async () => {
  return apiRequest("/cost-center/all", "GET");
};

export const addBusinessUnitRequest = async (data: {
  business_unit_id?: number;
  business_unit_code?: string;
  business_unit_name_eng?: string;
  business_unit_name_arb?: string;
}) => {
  return apiRequest("/business-unit/add", "POST", data);
};

export const editBusinessUnitRequest = async (data: {
  business_unit_id: number;
  business_unit_code?: string;
  business_unit_name_eng?: string;
  business_unit_name_arb?: string;
}) => {
  const { business_unit_id, ...payload } = data;
  return apiRequest(`/business-unit/edit/${business_unit_id}`, "PUT", payload);
};

// ── IFM Location Master APIs ──────────────────────────────────────────
export const addIfmLocationMasterRequest = async (data: {
  project_name: string;
  location_code?: string;
  location_name?: string;
  latitude: number;
  longitude: number;
  radius?: string | number;
  geolocation?: string;
  city?: string;
  country_code?: string;
  entity?: string;
  active_flag?: boolean;
}) => {
  return apiRequest("/ifm-location-master/add", "POST", data);
};

export const editIfmLocationMasterRequest = async (data: {
  location_id: number;
  project_name?: string;
  location_code?: string;
  location_name?: string;
  latitude?: number;
  longitude?: number;
  radius?: string | number;
  geolocation?: string;
  city?: string;
  country_code?: string;
  entity?: string;
  active_flag?: boolean;
}) => {
  const { location_id, ...payload } = data;
  return apiRequest(`/ifm-location-master/update/${location_id}`, "PUT", payload);
};

export const getIfmLocationMasterById = async (location_id: number) => {
  return apiRequest(`/ifm-location-master/get/${location_id}`, "GET");
};

export const deleteIfmLocationMasterRequest = async (location_id: number) => {
  return apiRequest(`/ifm-location-master/delete/${location_id}`, "DELETE");
};

export const getAllIfmLocationMasterUnpaginated = async () => {
  return apiRequest("/ifm-location-master/", "GET");
};

// ── IFM Employee Location Mapping APIs ────────────────────────────────
export const addIfmEmployeeLocationMappingRequest = async (data: {
  employee_number: string;
  location_id: number;
  from_date?: string;
  to_date?: string;
  last_changed_date?: string;
  last_changed_time?: string;
  active_flag?: boolean;
}) => {
  return apiRequest("/ifm-employee-location-mapping/add", "POST", data);
};

export const addBulkIfmEmployeeLocationMappingRequest = async (data: {
  employee_number: string;
  location_ids: number[];
  from_date?: string;
  to_date?: string;
  last_changed_date?: string;
  last_changed_time?: string;
  active_flag?: boolean;
}) => {
  return apiRequest("/ifm-employee-location-mapping/add-bulk", "POST", data);
};

export const editIfmEmployeeLocationMappingRequest = async (data: {
  mapping_id: number;
  employee_number?: string;
  location_id?: number;
  from_date?: string;
  to_date?: string;
  last_changed_date?: string;
  last_changed_time?: string;
  active_flag?: boolean;
}) => {
  const { mapping_id, ...payload } = data;
  return apiRequest(`/ifm-employee-location-mapping/update/${mapping_id}`, "PUT", payload);
};

export const getIfmEmployeeLocationMappingById = async (mapping_id: number) => {
  return apiRequest(`/ifm-employee-location-mapping/get/${mapping_id}`, "GET");
};

export const deleteIfmEmployeeLocationMappingRequest = async (mapping_id: number) => {
  return apiRequest(`/ifm-employee-location-mapping/delete/${mapping_id}`, "DELETE");
};

export const getIfmEmployeeLocationMappingByEmployee = async (employeeNumber: string) => {
  return apiRequest(`/ifm-employee-location-mapping/by-employee/${encodeURIComponent(employeeNumber)}`, "GET");
};

export const getIfmEmployeeLocationMappingByLocation = async (location_id: number) => {
  return apiRequest(`/ifm-employee-location-mapping/by-location/${location_id}`, "GET");
};

// ── Cost Code Master APIs ─────────────────────────────────────────────
export const addCostCodeMasterRequest = async (data: {
  cost_code?: string;
  cost_center?: string;
  geocoordinates?: string;
  radius?: number | null;
  start_time?: string;
  end_time?: string;
  permit_extra_hours_flag?: boolean;
  extra_hours?: number;
  effective_from?: string;
  effective_to?: string;
  break_start?: string;
  break_end?: string;
  week_off?: string;
}) => {
  return apiRequest("/cost-code-master/add", "POST", data);
};

export const addBulkCostCodeMasterRequest = async (data: {
  items: Array<{
    cost_code?: string;
    cost_center?: string;
    geocoordinates?: string;
    radius?: number | null;
    start_time?: string;
    end_time?: string;
    permit_extra_hours_flag?: boolean;
    extra_hours?: number;
    effective_from?: string;
    effective_to?: string;
    break_start?: string;
    break_end?: string;
    week_off?: string;
  }>;
}) => {
  return apiRequest("/cost-code-master/add-bulk", "POST", data);
};

export const editCostCodeMasterRequest = async (data: {
  id: number;
  cost_code?: string;
  cost_center?: string;
  geocoordinates?: string;
  radius?: number | null;
  start_time?: string;
  end_time?: string;
  permit_extra_hours_flag?: boolean;
  extra_hours?: number;
  effective_from?: string;
  effective_to?: string;
  break_start?: string;
  break_end?: string;
  week_off?: string;
}) => {
  const { id, ...payload } = data;
  return apiRequest(`/cost-code-master/update/${id}`, "PUT", payload);
};

export const getCostCodeMasterById = async (id: number) => {
  return apiRequest(`/cost-code-master/get/${id}`, "GET");
};

export const deleteCostCodeMasterRequest = async (id: number) => {
  return apiRequest(`/cost-code-master/delete/${id}`, "DELETE");
};

export const deleteBulkCostCodeMasterRequest = async (ids: number[]) => {
  return apiRequest("/cost-code-master/delete-many", "POST", { ids });
};

export const getAllCostCodeMasterUnpaginated = async () => {
  return apiRequest("/cost-code-master", "GET");
};

// ── PCP Location Master APIs ──────────────────────────────────────────
export const addPcpLocationMasterRequest = async (data: {
  project_name: string;
  location_code?: string;
  location_name?: string;
  latitude: number;
  longitude: number;
  radius?: string | number;
  geolocation?: string;
  city?: string;
  country_code?: string;
  entity?: string;
  active_flag?: boolean;
}) => {
  return apiRequest("/pcp-location-master/add", "POST", data);
};

export const editPcpLocationMasterRequest = async (data: {
  location_id: number;
  project_name?: string;
  location_code?: string;
  location_name?: string;
  latitude?: number;
  longitude?: number;
  radius?: string | number;
  geolocation?: string;
  city?: string;
  country_code?: string;
  entity?: string;
  active_flag?: boolean;
}) => {
  const { location_id, ...payload } = data;
  return apiRequest(`/pcp-location-master/update/${location_id}`, "PUT", payload);
};

export const getPcpLocationMasterById = async (location_id: number) => {
  return apiRequest(`/pcp-location-master/get/${location_id}`, "GET");
};

export const deletePcpLocationMasterRequest = async (location_id: number) => {
  return apiRequest(`/pcp-location-master/delete/${location_id}`, "DELETE");
};

export const deleteBulkPcpLocationMasterRequest = async (ids: number[]) => {
  return apiRequest("/pcp-location-master/delete", "DELETE", { ids });
};

export const getAllPcpLocationMasterUnpaginated = async (params?: { is_active?: boolean; location_ids?: string }) => {
  const query = new URLSearchParams();
  if (params?.is_active !== undefined) query.set("is_active", String(params.is_active));
  if (params?.location_ids) query.set("location_ids", params.location_ids);
  const qStr = query.toString();
  return apiRequest(`/pcp-location-master${qStr ? `?${qStr}` : ""}`, "GET");
};

// ── Basatin Employee Location Mapping APIs ────────────────────────────
export const addBasatinEmployeeLocationMappingRequest = async (data: {
  employee_number: string;
  cost_code: string;
  from_date?: string | null;
  to_date?: string | null;
  last_changed_date?: string | null;
  last_changed_time?: string | null;
  active_flag?: boolean;
}) => {
  return apiRequest("/basatin-employee-location-mapping/add", "POST", data);
};

export const addBulkBasatinEmployeeLocationMappingRequest = async (data: {
  items: Array<{
    employee_number: string;
    cost_code: string;
    from_date?: string | null;
    to_date?: string | null;
    last_changed_date?: string | null;
    last_changed_time?: string | null;
    active_flag?: boolean;
  }>;
}) => {
  return apiRequest("/basatin-employee-location-mapping/add-bulk", "POST", data);
};

export const editBasatinEmployeeLocationMappingRequest = async (data: {
  mapping_id: number;
  employee_number?: string;
  cost_code?: string;
  from_date?: string | null;
  to_date?: string | null;
  last_changed_date?: string | null;
  last_changed_time?: string | null;
  active_flag?: boolean;
}) => {
  const { mapping_id, ...payload } = data;
  return apiRequest(`/basatin-employee-location-mapping/update/${mapping_id}`, "PUT", payload);
};

export const getBasatinEmployeeLocationMappingById = async (mapping_id: number) => {
  return apiRequest(`/basatin-employee-location-mapping/get/${mapping_id}`, "GET");
};

export const deleteBasatinEmployeeLocationMappingRequest = async (mapping_id: number) => {
  return apiRequest(`/basatin-employee-location-mapping/delete/${mapping_id}`, "DELETE");
};

export const deleteBulkBasatinEmployeeLocationMappingRequest = async (ids: number[]) => {
  return apiRequest("/basatin-employee-location-mapping/delete-many", "DELETE", { ids });
};

export const getAllBasatinEmployeeLocationMappingUnpaginated = async (params?: {
  search?: string;
  employee_number?: string;
  cost_code?: string;
  active_flag?: boolean;
}) => {
  const query = new URLSearchParams();
  if (params?.search) query.set("search", params.search);
  if (params?.employee_number) query.set("employee_number", params.employee_number);
  if (params?.cost_code) query.set("cost_code", params.cost_code);
  if (params?.active_flag !== undefined) query.set("active_flag", String(params.active_flag));
  const qStr = query.toString();
  return apiRequest(`/basatin-employee-location-mapping${qStr ? `?${qStr}` : ""}`, "GET");
};

export type SparkEmployeeLocationPayload = {
  EmployeeNumber: string;
  NameEng?: string | null;
  LocationCode?: string | null;
  LocationEng?: string | null;
  CountryCode?: string | null;
  Radius?: string | null;
  Geolocation?: string | null;
  latitude?: number;
  longitude?: number;
  City?: string | null;
  FromDate?: string | null;
  ToDate?: string | null;
};

export const addSparkEmployeeLocationRequest = async (data: SparkEmployeeLocationPayload) => {
  return apiRequest("/spark-employee-location/add", "POST", data);
};

export const editSparkEmployeeLocationRequest = async (
  data: SparkEmployeeLocationPayload & { location_id: number }
) => {
  const { location_id, ...payload } = data;
  return apiRequest(`/spark-employee-location/update/${location_id}`, "PUT", payload);
};

export const getSparkEmployeeLocationById = async (location_id: number) => {
  return apiRequest(`/spark-employee-location/get/${location_id}`, "GET");
};

export const deleteSparkEmployeeLocationRequest = async (location_id: number) => {
  return apiRequest(`/spark-employee-location/delete/${location_id}`, "DELETE");
};

export const deleteBulkSparkEmployeeLocationRequest = async (ids: number[]) => {
  return apiRequest("/spark-employee-location/delete", "DELETE", { ids });
};

export const getAllSparkEmployeeLocationUnpaginated = async (params?: {
  employee_number?: string;
  location_ids?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.employee_number) query.set("employee_number", params.employee_number);
  if (params?.location_ids) query.set("location_ids", params.location_ids);
  const qStr = query.toString();
  return apiRequest(`/spark-employee-location${qStr ? `?${qStr}` : ""}`, "GET");
};

export type OpenLocationPayload = {
  employee_id?: number | null;
  employee_number?: string | null;
  employee_name?: string | null;
  is_active?: boolean;
};

export const addOpenLocationRequest = async (data: OpenLocationPayload) => {
  return apiRequest("/open-location/add", "POST", data);
};

export const deleteOpenLocationRequest = async (open_location_id: number) => {
  return apiRequest(`/open-location/delete/${open_location_id}`, "DELETE");
};

export const deleteBulkOpenLocationRequest = async (ids: number[]) => {
  return apiRequest("/open-location/delete", "DELETE", { ids });
};