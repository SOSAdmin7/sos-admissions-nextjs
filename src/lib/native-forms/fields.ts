export type FormKind = "ordering" | "onboarding";
export interface FormField { id: string; type: string; required: boolean; maxLength: number | null; placeholder: string; label: string; }
export const forms: Record<FormKind, { title: string; sectionHeading: string | null; fields: FormField[] }> = {
  "onboarding": {
    "title": "SOS Admissions Preliminary Information Form",
    "sectionHeading": null,
    "fields": [
      {
        "id": "Field1",
        "type": "textarea",
        "required": false,
        "maxLength": null,
        "placeholder": "Optional",
        "label": "What are your educational and professional aspirations? (This section is optional)"
      },
      {
        "id": "Field326",
        "type": "textarea",
        "required": false,
        "maxLength": null,
        "placeholder": "Optional",
        "label": "Which programs, colleges, or universities are you particularly interested in? (This section is optional)"
      },
      {
        "id": "Field329",
        "type": "textarea",
        "required": false,
        "maxLength": null,
        "placeholder": "Optional",
        "label": "Is there anything else you would like to share with us? (This section is optional)"
      },
      {
        "id": "Field323",
        "type": "text",
        "required": true,
        "maxLength": 255,
        "placeholder": "",
        "label": "Full Name"
      },
      {
        "id": "Field8",
        "type": "tel",
        "required": true,
        "maxLength": 255,
        "placeholder": "",
        "label": "Phone Number (Please include the international country code)"
      },
      {
        "id": "Field4",
        "type": "email",
        "required": true,
        "maxLength": 255,
        "placeholder": "",
        "label": "Email Address"
      },
      {
        "id": "Field321",
        "type": "text",
        "required": false,
        "maxLength": 255,
        "placeholder": "Optional",
        "label": "Additional Contact Options: WhatsApp, WeChat, Skype (This section is optional)"
      }
    ]
  },
  "ordering": {
    "title": "SOS Admissions Ordering Form",
    "sectionHeading": "What Are Your Educational Goals? (Optional)",
    "fields": [
      {
        "id": "Field1",
        "type": "textarea",
        "required": false,
        "maxLength": null,
        "placeholder": "Optional",
        "label": "Which colleges or universities you would like to apply to, and/or which cities do you prefer? Please also indicate the concentration you plan to pursue."
      },
      {
        "id": "Field4",
        "type": "email",
        "required": true,
        "maxLength": 255,
        "placeholder": "",
        "label": "Email"
      },
      {
        "id": "Field326",
        "type": "text",
        "required": true,
        "maxLength": 255,
        "placeholder": "",
        "label": "Phone Number (including international country code)"
      },
      {
        "id": "Field323",
        "type": "text",
        "required": true,
        "maxLength": 255,
        "placeholder": "",
        "label": "Name"
      },
      {
        "id": "Field321",
        "type": "text",
        "required": false,
        "maxLength": 255,
        "placeholder": "Optional",
        "label": "WhatsApp / WeChat"
      }
    ]
  }
};
