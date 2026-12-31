export type Role = 'privacy_lead' | 'security_lead' | 'employee' | 'auditor';

export interface Company {
  id: string;
  name: string;
  role: Role;
}

export const roleNames: Record<Role, string> = {
  privacy_lead: 'Privacy lead',
  security_lead: 'Security lead',
  employee: 'Employee',
  auditor: 'External auditor',
};
