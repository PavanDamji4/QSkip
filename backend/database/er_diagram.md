# Canteen Pre-Order System ER Diagram

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    CATEGORIES ||--o{ MENU_ITEMS : groups
    TIME_SLOTS ||--o{ ORDERS : schedules
    ORDERS ||--|{ ORDER_ITEMS : contains
    MENU_ITEMS ||--o{ ORDER_ITEMS : included_in
    ORDERS ||--o| PAYMENTS : has
    ORDERS ||--o{ NEGOTIATIONS : receives
    TIME_SLOTS ||--o{ NEGOTIATIONS : proposed_for
    USERS ||--o{ NOTIFICATIONS : receives
    ORDERS o|--o{ NOTIFICATIONS : references
    ORDERS ||--o{ ORDER_STATUS_LOG : records

    USERS {
        int user_id PK
        varchar name
        varchar email UK
        varchar phone
        varchar password_hash
        enum role
    }
    CATEGORIES {
        int category_id PK
        varchar name UK
    }
    MENU_ITEMS {
        int item_id PK
        int category_id FK
        varchar name
        decimal price
        int prep_minutes
        int load_units
        boolean is_available
    }
    TIME_SLOTS {
        int slot_id PK
        date slot_date
        time start_time
        time end_time
        int capacity_units
        int used_units
        boolean is_open
    }
    ORDERS {
        int order_id PK
        int user_id FK
        int slot_id FK
        enum status
        decimal total_amount
        int load_units
        int token_no
        char pickup_code
    }
    ORDER_ITEMS {
        int order_id PK, FK
        int item_id PK, FK
        int quantity
        decimal price_at_order
    }
    PAYMENTS {
        int payment_id PK
        int order_id FK, UK
        decimal amount
        enum method
        enum status
        varchar txn_ref
    }
    NEGOTIATIONS {
        int offer_id PK
        int order_id FK
        int proposed_slot_id FK
        enum status
        datetime expires_at
    }
    NOTIFICATIONS {
        int notif_id PK
        int user_id FK
        int order_id FK
        varchar message
        boolean is_read
    }
    ORDER_STATUS_LOG {
        int log_id PK
        int order_id FK
        enum old_status
        enum new_status
        timestamp changed_at
    }
```
