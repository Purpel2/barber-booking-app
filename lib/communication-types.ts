export type CampaignButtonStyle = "primary" | "secondary" | "outline";

export type CampaignButtonPreset =
    | "RESERVATIONS"
    | "SERVICES"
    | "MEMBERSHIP"
    | "APPOINTMENTS"
    | "REVIEWS"
    | "CONTACT"
    | "CUSTOM";

export interface CampaignButton {
    id: string;
    label: string;
    url: string;
    style: CampaignButtonStyle;
    preset?: CampaignButtonPreset;
}

