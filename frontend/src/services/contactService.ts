import { apiClient } from "./apiClient";

export type ContactPayload = {
  name: string;
  email: string;
  subject: string;
  content: string;
};

export type ContactResponse = {
  ok: boolean;
  message: string;
};

export const contactService = {
  submit: async (payload: ContactPayload): Promise<ContactResponse> => {
    if (!apiClient.useBackend) {
      throw new Error("Backend is required to submit the contact form.");
    }
    return apiClient.post<ContactResponse>("/public/contact", payload);
  },
};
