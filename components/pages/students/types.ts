export interface Classroom {
  id: string | number;
  name: string;
  semester_id?: number | null;
}

export interface Student {
  id: string | number;
  student_code?: string;
  name: string;
  grade_level?: string;
  branch?: string | null;
  email?: string;
  classroom_id?: string | number | null;
  classroom_name?: string | null;
  avatar?: string | null;
}

export interface ImportRow {
  student_code?: string;
  name: string;
  grade_level?: string;
  branch?: string;
  email?: string;
  avatar?: string | null;
}

export interface StudentFormState {
  name: string;
  student_code: string;
  grade_level: string;
  branch: string;
  email: string;
  classroom_id: string;
  avatar: string;
  remove_avatar: boolean;
}

export const EMPTY_STUDENT_FORM: StudentFormState = {
  name: '',
  student_code: '',
  grade_level: '',
  branch: '',
  email: '',
  classroom_id: '',
  avatar: '',
  remove_avatar: false,
};

export interface StudentsPageResponse {
  data: Student[];
  meta: {
    total: number;
    page: number;
    limit: number;
    total_pages: number;
  };
}
