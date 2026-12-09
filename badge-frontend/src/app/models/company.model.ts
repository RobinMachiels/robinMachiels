export interface Company {
  id: number;
  name: string;
  address: string;
  city: string;
  zip: string;
  created_at?: string;
  updated_at?: string;
}

export interface CreateCompanyRequest {
  name: string;
  address: string;
  city: string;
  zip: string;
}
