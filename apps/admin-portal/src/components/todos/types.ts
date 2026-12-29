export interface Todo {
    id: string;
    project_id: string;
    title: string;
    description: string;
    assignee_id: string;
    status: 'Todo' | 'In Progress' | 'Done';
    due_date: string;
    created_at: string;
    projects?: {
        name: string;
        color: string;
    };
    members?: {
        full_name: string;
    };
    todo_assignees?: Array<{
        member_id: string;
        members?: {
            id: string;
            full_name: string;
        };
    }>;
}

export interface Project {
    id: string;
    name: string;
}
