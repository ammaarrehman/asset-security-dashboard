export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "archived_devices": {
                  Row: {
                    "archived_at": string,"id": string,"name": string,"org_id": string,"type": Database["public"]['Enums']["device_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string,"id": string,"name": string,"org_id": string,"type": Database["public"]['Enums']["device_type"]
                  }
                  Update: {
                    "archived_at"?: string,"id"?: string,"name"?: string,"org_id"?: string,"type"?: Database["public"]['Enums']["device_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "archived_devices_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"assets": {
                  Row: {
                    "asset_tag": string,"assigned_to": string | null,"backup": Database["public"]['Enums']["backup_state"],"created_at": string,"created_by": string | null,"endpoint": Database["public"]['Enums']["endpoint_state"],"id": string,"name": string,"notes": string,"org_id": string,"os": string,"owner": string,"patch": Database["public"]['Enums']["patch_state"],"provenance": NonNullable<Json>,"reviewed": string | null,"type": Database["public"]['Enums']["device_type"],"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_tag"?: string,"assigned_to"?: string | null,"backup"?: Database["public"]['Enums']["backup_state"],"created_at"?: string,"created_by"?: string | null,"endpoint"?: Database["public"]['Enums']["endpoint_state"],"id"?: string,"name": string,"notes"?: string,"org_id": string,"os"?: string,"owner"?: string,"patch"?: Database["public"]['Enums']["patch_state"],"provenance"?: NonNullable<Json>,"reviewed"?: string | null,"type": Database["public"]['Enums']["device_type"],"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "asset_tag"?: string,"assigned_to"?: string | null,"backup"?: Database["public"]['Enums']["backup_state"],"created_at"?: string,"created_by"?: string | null,"endpoint"?: Database["public"]['Enums']["endpoint_state"],"id"?: string,"name"?: string,"notes"?: string,"org_id"?: string,"os"?: string,"owner"?: string,"patch"?: Database["public"]['Enums']["patch_state"],"provenance"?: NonNullable<Json>,"reviewed"?: string | null,"type"?: Database["public"]['Enums']["device_type"],"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "assets_org_id_assigned_to_fkey"
      columns: ["org_id","assigned_to"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "assets_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_label": string | null,"at": string,"changes": NonNullable<Json>,"entity_id": string,"entity_label": string | null,"entity_type": string,"id": number,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_label"?: string | null,"at"?: string,"changes": NonNullable<Json>,"entity_id": string,"entity_label"?: string | null,"entity_type": string,"id"?: never,"org_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_label"?: string | null,"at"?: string,"changes"?: NonNullable<Json>,"entity_id"?: string,"entity_label"?: string | null,"entity_type"?: string,"id"?: never,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"device_custody": {
                  Row: {
                    "asset_id": string,"handed_off_on": string,"handoff_note": string,"holder_kind": Database["public"]['Enums']["device_holder_kind"],"holder_name": string,"id": number,"issued_at": string,"issued_by": string,"org_id": string,"return_requested_at": string | null,"return_requested_by": string | null,"returned_at": string | null,"returned_by": string | null,"returned_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id": string,"handed_off_on": string,"handoff_note"?: string,"holder_kind": Database["public"]['Enums']["device_holder_kind"],"holder_name": string,"id"?: never,"issued_at"?: string,"issued_by": string,"org_id": string,"return_requested_at"?: string | null,"return_requested_by"?: string | null,"returned_at"?: string | null,"returned_by"?: string | null,"returned_on"?: string | null
                  }
                  Update: {
                    "asset_id"?: string,"handed_off_on"?: string,"handoff_note"?: string,"holder_kind"?: Database["public"]['Enums']["device_holder_kind"],"holder_name"?: string,"id"?: never,"issued_at"?: string,"issued_by"?: string,"org_id"?: string,"return_requested_at"?: string | null,"return_requested_by"?: string | null,"returned_at"?: string | null,"returned_by"?: string | null,"returned_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_custody_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"finding_events": {
                  Row: {
                    "actor_id": string | null,"actor_label": string | null,"asset_id": string,"at": string,"category": Database["public"]['Enums']["finding_category"],"code": string,"evidence": NonNullable<Json>,"id": number,"kind": Database["public"]['Enums']["finding_kind"],"org_id": string,"provenance": NonNullable<Json>,"transition": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_label"?: string | null,"asset_id": string,"at": string,"category": Database["public"]['Enums']["finding_category"],"code": string,"evidence": NonNullable<Json>,"id"?: never,"kind": Database["public"]['Enums']["finding_kind"],"org_id": string,"provenance"?: NonNullable<Json>,"transition": string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_label"?: string | null,"asset_id"?: string,"at"?: string,"category"?: Database["public"]['Enums']["finding_category"],"code"?: string,"evidence"?: NonNullable<Json>,"id"?: never,"kind"?: Database["public"]['Enums']["finding_kind"],"org_id"?: string,"provenance"?: NonNullable<Json>,"transition"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "finding_events_org_id_asset_id_category_fkey"
      columns: ["org_id","asset_id","category"]
isOneToOne: false
      referencedRelation: "finding_states"
      referencedColumns: ["org_id","asset_id","category"]
    }
                  ]
                },"finding_states": {
                  Row: {
                    "asset_id": string,"category": Database["public"]['Enums']["finding_category"],"changed_at": string,"code": string,"evidence": NonNullable<Json>,"first_recorded_at": string,"kind": Database["public"]['Enums']["finding_kind"],"org_id": string,"provenance": NonNullable<Json>,"reopened": boolean,"resolved_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id": string,"category": Database["public"]['Enums']["finding_category"],"changed_at": string,"code": string,"evidence": NonNullable<Json>,"first_recorded_at": string,"kind": Database["public"]['Enums']["finding_kind"],"org_id": string,"provenance"?: NonNullable<Json>,"reopened"?: boolean,"resolved_at"?: string | null
                  }
                  Update: {
                    "asset_id"?: string,"category"?: Database["public"]['Enums']["finding_category"],"changed_at"?: string,"code"?: string,"evidence"?: NonNullable<Json>,"first_recorded_at"?: string,"kind"?: Database["public"]['Enums']["finding_kind"],"org_id"?: string,"provenance"?: NonNullable<Json>,"reopened"?: boolean,"resolved_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "finding_states_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"follow_ups": {
                  Row: {
                    "archived_asset_id": string | null,"asset_id": string | null,"assigned_to": string | null,"category": Database["public"]['Enums']["finding_category"] | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"description": string,"due_on": string | null,"id": string,"note": string,"org_id": string,"priority": Database["public"]['Enums']["work_priority"],"status": Database["public"]['Enums']["follow_up_status"],"title": string,"updated_at": string,"updated_by": string | null,"version": number,"work_category": Database["public"]['Enums']["work_category"]
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_asset_id"?: string | null,"asset_id"?: string | null,"assigned_to"?: string | null,"category"?: Database["public"]['Enums']["finding_category"] | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"due_on"?: string | null,"id"?: string,"note"?: string,"org_id": string,"priority"?: Database["public"]['Enums']["work_priority"],"status"?: Database["public"]['Enums']["follow_up_status"],"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"work_category"?: Database["public"]['Enums']["work_category"]
                  }
                  Update: {
                    "archived_asset_id"?: string | null,"asset_id"?: string | null,"assigned_to"?: string | null,"category"?: Database["public"]['Enums']["finding_category"] | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"due_on"?: string | null,"id"?: string,"note"?: string,"org_id"?: string,"priority"?: Database["public"]['Enums']["work_priority"],"status"?: Database["public"]['Enums']["follow_up_status"],"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"work_category"?: Database["public"]['Enums']["work_category"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "follow_ups_org_id_archived_asset_id_fkey"
      columns: ["org_id","archived_asset_id"]
isOneToOne: false
      referencedRelation: "archived_devices"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "follow_ups_org_id_asset_id_fkey"
      columns: ["org_id","asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "follow_ups_org_id_assigned_to_fkey"
      columns: ["org_id","assigned_to"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "follow_ups_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"org_id": string,"revoked_at": string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"org_id": string,"revoked_at"?: string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"org_id"?: string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"created_by": string | null,"org_id": string,"role": Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"org_id": string,"role": Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"org_id"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"review_window_days": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"review_window_days"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"review_window_days"?: number,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                },"profiles": {
                  Row: {
                    "display_name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name": string,"user_id": string
                  }
                  Update: {
                    "display_name"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"work_ticket_notes": {
                  Row: {
                    "actor_id": string | null,"actor_label": string | null,"body": string,"id": number,"org_id": string,"recorded_at": string | null,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_label"?: string | null,"body": string,"id"?: never,"org_id": string,"recorded_at"?: string | null,"ticket_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_label"?: string | null,"body"?: string,"id"?: never,"org_id"?: string,"recorded_at"?: string | null,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_ticket_notes_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"audit_page":
{ Args: { "p_before_at"?: string,"p_before_id"?: number,"p_limit"?: number,"p_org": string }; Returns: {
              "action": string,
"actor_id": string | null,
"actor_label": string | null,
"at": string,
"changes": NonNullable<Json>,
"entity_id": string,
"entity_label": string | null,
"entity_type": string,
"id": number,
"org_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "audit_log"
        isOneToOne: false
        isSetofReturn: true
      } },
"change_device_custody":
{ Args: { "p_action": Database["public"]['Enums']["device_custody_status"],"p_asset": string,"p_expected_id"?: number,"p_expected_status"?: Database["public"]['Enums']["device_custody_status"],"p_holder_kind"?: Database["public"]['Enums']["device_holder_kind"],"p_holder_name"?: string,"p_note"?: string,"p_on"?: string,"p_org": string }; Returns: undefined
                           },
"change_member_role":
{ Args: { "p_org": string,"p_role": Database["public"]['Enums']["member_role"],"p_user": string }; Returns: undefined
                           },
"create_assets":
{ Args: { "p_org": string,"p_records": Json }; Returns: {
              "asset_tag": string,
"assigned_to": string | null,
"backup": Database["public"]['Enums']["backup_state"],
"created_at": string,
"created_by": string | null,
"endpoint": Database["public"]['Enums']["endpoint_state"],
"id": string,
"name": string,
"notes": string,
"org_id": string,
"os": string,
"owner": string,
"patch": Database["public"]['Enums']["patch_state"],
"provenance": NonNullable<Json>,
"reviewed": string | null,
"type": Database["public"]['Enums']["device_type"],
"updated_at": string,
"updated_by": string | null,
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "assets"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_follow_up":
{ Args: { "p_asset": string,"p_category": Database["public"]['Enums']["finding_category"],"p_fields": Json,"p_org": string }; Returns: {
              "archived_asset_id": string | null,
"asset_id": string | null,
"assigned_to": string | null,
"category": Database["public"]['Enums']["finding_category"] | null,
"completed_at": string | null,
"created_at": string,
"created_by": string | null,
"description": string,
"due_on": string | null,
"id": string,
"note": string,
"org_id": string,
"priority": Database["public"]['Enums']["work_priority"],
"status": Database["public"]['Enums']["follow_up_status"],
"title": string,
"updated_at": string,
"updated_by": string | null,
"version": number,
"work_category": Database["public"]['Enums']["work_category"]
            }
                          SetofOptions: {
        from: "*"
        to: "follow_ups"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_invitation":
{ Args: { "p_email": string,"p_org": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: {
              "invitation_id": string,"token": string
            }[]
                           },
"create_work_ticket":
{ Args: { "p_asset"?: string,"p_fields": Json,"p_finding"?: Database["public"]['Enums']["finding_category"],"p_org": string }; Returns: {
              "archived_asset_id": string | null,
"asset_id": string | null,
"assigned_to": string | null,
"category": Database["public"]['Enums']["finding_category"] | null,
"completed_at": string | null,
"created_at": string,
"created_by": string | null,
"description": string,
"due_on": string | null,
"id": string,
"note": string,
"org_id": string,
"priority": Database["public"]['Enums']["work_priority"],
"status": Database["public"]['Enums']["follow_up_status"],
"title": string,
"updated_at": string,
"updated_by": string | null,
"version": number,
"work_category": Database["public"]['Enums']["work_category"]
            }
                          SetofOptions: {
        from: "*"
        to: "follow_ups"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_asset":
{ Args: { "p_expected_version": number,"p_id": string,"p_org": string }; Returns: undefined
                           },
"delete_follow_up":
{ Args: { "p_expected_version": number,"p_id": string,"p_org": string }; Returns: undefined
                           },
"device_audit_page":
{ Args: { "p_asset": string,"p_before_at"?: string,"p_before_id"?: string,"p_org": string }; Returns: {
              "action": string,"actor_label": string,"at": string,"id": string
            }[]
                           },
"finding_history_page":
{ Args: { "p_after_asset"?: string,"p_after_category"?: Database["public"]['Enums']["finding_category"],"p_limit"?: number,"p_org": string }; Returns: {
              "archived_at": string,"archived_name": string,"asset_id": string,"category": Database["public"]['Enums']["finding_category"],"changed_at": string,"evidence": Json,"first_recorded_at": string,"provenance": Json,"reopened": boolean,"resolved_at": string
            }[]
                           },
"import_assets":
{ Args: { "p_org": string,"p_records": Json }; Returns: {
              "asset_tag": string,
"assigned_to": string | null,
"backup": Database["public"]['Enums']["backup_state"],
"created_at": string,
"created_by": string | null,
"endpoint": Database["public"]['Enums']["endpoint_state"],
"id": string,
"name": string,
"notes": string,
"org_id": string,
"os": string,
"owner": string,
"patch": Database["public"]['Enums']["patch_state"],
"provenance": NonNullable<Json>,
"reviewed": string | null,
"type": Database["public"]['Enums']["device_type"],
"updated_at": string,
"updated_by": string | null,
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "assets"
        isOneToOne: false
        isSetofReturn: true
      } },
"leave_organization":
{ Args: { "p_org": string }; Returns: undefined
                           },
"org_member_emails":
{ Args: { "p_org": string }; Returns: {
              "email": string,"user_id": string
            }[]
                           },
"preview_invitation":
{ Args: { "p_token": string }; Returns: {
              "email": string,"organization_name": string,"role": Database["public"]['Enums']["member_role"]
            }[]
                           },
"refresh_findings":
{ Args: { "p_org": string }; Returns: number
                           },
"remove_member":
{ Args: { "p_org": string,"p_user": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_id": string,"p_org": string }; Returns: undefined
                           },
"update_asset":
{ Args: { "p_expected_version": number,"p_id": string,"p_org": string,"p_patch": Json }; Returns: {
              "asset_tag": string,
"assigned_to": string | null,
"backup": Database["public"]['Enums']["backup_state"],
"created_at": string,
"created_by": string | null,
"endpoint": Database["public"]['Enums']["endpoint_state"],
"id": string,
"name": string,
"notes": string,
"org_id": string,
"os": string,
"owner": string,
"patch": Database["public"]['Enums']["patch_state"],
"provenance": NonNullable<Json>,
"reviewed": string | null,
"type": Database["public"]['Enums']["device_type"],
"updated_at": string,
"updated_by": string | null,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "assets"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_display_name":
{ Args: { "p_name": string }; Returns: undefined
                           },
"update_follow_up":
{ Args: { "p_expected_version": number,"p_id": string,"p_org": string,"p_patch": Json }; Returns: {
              "archived_asset_id": string | null,
"asset_id": string | null,
"assigned_to": string | null,
"category": Database["public"]['Enums']["finding_category"] | null,
"completed_at": string | null,
"created_at": string,
"created_by": string | null,
"description": string,
"due_on": string | null,
"id": string,
"note": string,
"org_id": string,
"priority": Database["public"]['Enums']["work_priority"],
"status": Database["public"]['Enums']["follow_up_status"],
"title": string,
"updated_at": string,
"updated_by": string | null,
"version": number,
"work_category": Database["public"]['Enums']["work_category"]
            }
                          SetofOptions: {
        from: "*"
        to: "follow_ups"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_organization":
{ Args: { "p_name": string,"p_org": string,"p_review_window": number }; Returns: {
              "created_at": string,
"id": string,
"name": string,
"review_window_days": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"work_activity":
{ Args: { "p_before_at"?: string,"p_before_id"?: number,"p_id": string,"p_org": string }; Returns: {
              "action": string,"actor_label": string,"at": string,"changes": Json,"id": number,"note": string
            }[]
                           },
"workspace_capacity":
{ Args: { "p_org": string }; Returns: {
              "enforced": boolean,"maximum": number,"metric": string,"used": number
            }[]
                           },
"workspace_custody":
{ Args: { "p_org": string }; Returns: {
              "asset_id": string,"custody_id": number,"holder_name": string,"status": Database["public"]['Enums']["device_custody_status"]
            }[]
                           },
"workspace_devices":
{ Args: { "p_org": string }; Returns: {
              "backup": Database["public"]['Enums']["backup_state"],"endpoint": Database["public"]['Enums']["endpoint_state"],"id": string,"name": string,"os": string,"patch": Database["public"]['Enums']["patch_state"],"provenance": Json,"reviewed": string,"type": Database["public"]['Enums']["device_type"],"updated_at": string
            }[]
                           },
"workspace_findings":
{ Args: { "p_org": string }; Returns: {
              "asset_id": string,"category": Database["public"]['Enums']["finding_category"],"code": string,"evidence": Json,"kind": Database["public"]['Enums']["finding_kind"]
            }[]
                           },
"workspace_summary":
{ Args: { "p_org": string }; Returns: Json
                           }
          }
          Enums: {
            "backup_state": "Enabled"|"Disabled"|"Unknown","device_custody_status": "issued"|"return_requested"|"returned","device_holder_kind": "employee"|"volunteer","device_type": "Laptop"|"Desktop"|"Server"|"Mobile"|"Network"|"Other","endpoint_state": "Enabled"|"Missing"|"Unknown","finding_category": "endpoint"|"patch"|"backup"|"missing"|"review","finding_kind": "gap"|"unknown","follow_up_status": "open"|"in_progress"|"blocked"|"done","member_role": "admin"|"worker"|"viewer","patch_state": "Up to date"|"Overdue"|"Unknown","work_category": "setup"|"issue"|"repair"|"return"|"maintenance"|"security","work_priority": "low"|"normal"|"high"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "backup_state": ["Enabled", "Disabled", "Unknown"],"device_custody_status": ["issued", "return_requested", "returned"],"device_holder_kind": ["employee", "volunteer"],"device_type": ["Laptop", "Desktop", "Server", "Mobile", "Network", "Other"],"endpoint_state": ["Enabled", "Missing", "Unknown"],"finding_category": ["endpoint", "patch", "backup", "missing", "review"],"finding_kind": ["gap", "unknown"],"follow_up_status": ["open", "in_progress", "blocked", "done"],"member_role": ["admin", "worker", "viewer"],"patch_state": ["Up to date", "Overdue", "Unknown"],"work_category": ["setup", "issue", "repair", "return", "maintenance", "security"],"work_priority": ["low", "normal", "high"]
          }
        }
} as const
