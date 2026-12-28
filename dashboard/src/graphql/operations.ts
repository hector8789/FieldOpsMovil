import { graphql } from './generated';

export const ORDER_FIELDS = graphql(`
  fragment OrderFields on ServiceOrder {
    id
    code
    title
    status
    priority
    version
    scheduledAt
    updatedAt
    availableTransitions
    customer {
      id
      name
    }
    assignedTechnician {
      id
      fullName
    }
    location {
      address
      latitude
      longitude
    }
  }
`);

export const AUTH_FIELDS = graphql(`
  fragment AuthFields on AuthPayload {
    accessToken
    accessTokenExpiresAt
    refreshToken
    user {
      ...ViewerFields
    }
  }
`);

export const VIEWER_FIELDS = graphql(`
  fragment ViewerFields on User {
    id
    fullName
    role
    organization {
      id
      name
      timezone
    }
  }
`);

export const LOGIN = graphql(`
  mutation Login($input: LoginInput!) {
    login(input: $input) {
      ...AuthFields
    }
  }
`);

export const REFRESH_SESSION = graphql(`
  mutation RefreshSession($refreshToken: String!) {
    refreshSession(refreshToken: $refreshToken) {
      ...AuthFields
    }
  }
`);

export const LOGOUT = graphql(`
  mutation Logout($refreshToken: String!) {
    logout(refreshToken: $refreshToken)
  }
`);

export const ME = graphql(`
  query Me {
    me {
      ...ViewerFields
    }
  }
`);

export const ORDERS = graphql(`
  query Orders($first: Int!, $after: String, $filter: ServiceOrderFilter, $sort: OrderSort!) {
    serviceOrders(first: $first, after: $after, filter: $filter, sort: $sort) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          ...OrderFields
        }
      }
    }
  }
`);

export const MAP_ORDERS = graphql(`
  query MapOrders($first: Int!, $filter: ServiceOrderFilter, $sort: OrderSort!) {
    serviceOrders(first: $first, filter: $filter, sort: $sort) {
      totalCount
      edges {
        node {
          ...OrderFields
        }
      }
    }
  }
`);

export const ORDER_DETAIL = graphql(`
  query OrderDetail($id: ID!) {
    serviceOrder(id: $id) {
      ...OrderFields
      customer {
        id
        name
        defaultLocation {
          address
          latitude
          longitude
        }
      }
      description
      createdAt
      startedAt
      completedAt
      evidence {
        id
        kind
        note
        photoUrl
        visibleToClient
        capturedAt
        createdBy {
          id
          fullName
        }
      }
      events {
        ...EventFields
      }
    }
  }
`);

export const EVENT_FIELDS = graphql(`
  fragment EventFields on ServiceOrderEvent {
    id
    type
    fromStatus
    toStatus
    note
    createdAt
    actor {
      id
      fullName
    }
  }
`);

export const METRICS = graphql(`
  query Metrics($from: DateTime!, $to: DateTime!) {
    dashboardMetrics(from: $from, to: $to) {
      activeCount
      unassignedCount
      overdueCount
      urgentActiveCount
      completedInPeriod
      averageResolutionMinutes
      countsByStatus {
        status
        count
      }
    }
  }
`);

export const TECHNICIANS = graphql(`
  query Technicians {
    users(first: 100, filter: { role: TECHNICIAN, isActive: true }) {
      edges {
        node {
          id
          fullName
        }
      }
    }
  }
`);

export const CUSTOMER_FIELDS = graphql(`
  fragment CustomerFields on Customer {
    id
    name
    contactName
    email
    phone
    isActive
    defaultLocation {
      address
      latitude
      longitude
    }
  }
`);

export const USER_FIELDS = graphql(`
  fragment UserFields on User {
    id
    fullName
    email
    phone
    role
    isActive
    customer {
      id
      name
    }
  }
`);

export const CUSTOMERS = graphql(`
  query Customers($first: Int!, $after: String, $search: String, $isActive: Boolean) {
    customers(first: $first, after: $after, search: $search, isActive: $isActive) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          ...CustomerFields
        }
      }
    }
  }
`);

export const USERS = graphql(`
  query Users($first: Int!, $after: String, $filter: UserFilter) {
    users(first: $first, after: $after, filter: $filter) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          ...UserFields
        }
      }
    }
  }
`);

export const CREATE_CUSTOMER = graphql(`
  mutation CreateCustomer($input: CreateCustomerInput!) {
    createCustomer(input: $input) {
      ...CustomerFields
    }
  }
`);

export const UPDATE_CUSTOMER = graphql(`
  mutation UpdateCustomer($input: UpdateCustomerInput!) {
    updateCustomer(input: $input) {
      ...CustomerFields
    }
  }
`);

export const CREATE_USER = graphql(`
  mutation CreateUser($input: CreateUserInput!) {
    createUser(input: $input) {
      ...UserFields
    }
  }
`);

export const UPDATE_USER = graphql(`
  mutation UpdateUser($input: UpdateUserInput!) {
    updateUser(input: $input) {
      ...UserFields
    }
  }
`);

export const CHANGE_STATUS = graphql(`
  mutation ChangeStatus($input: ChangeOrderStatusInput!) {
    changeOrderStatus(input: $input) {
      ...OrderFields
    }
  }
`);

export const ASSIGN_TECHNICIAN = graphql(`
  mutation AssignTechnician($input: AssignTechnicianInput!) {
    assignTechnician(input: $input) {
      ...OrderFields
    }
  }
`);

export const CHANGE_PRIORITY = graphql(`
  mutation ChangePriority($input: UpdateServiceOrderInput!) {
    updateServiceOrder(input: $input) {
      ...OrderFields
    }
  }
`);

export const CHANGE_LOCATION = graphql(`
  mutation ChangeLocation($input: UpdateServiceOrderInput!) {
    updateServiceOrder(input: $input) {
      ...OrderFields
    }
  }
`);

export const SHARE_EVIDENCE = graphql(`
  mutation ShareEvidence($evidenceId: ID!, $visibleToClient: Boolean!) {
    setEvidenceVisibility(evidenceId: $evidenceId, visibleToClient: $visibleToClient) {
      id
      visibleToClient
    }
  }
`);

export const CREATE_ORDER = graphql(`
  mutation CreateOrder($input: CreateServiceOrderInput!) {
    createServiceOrder(input: $input) {
      ...OrderFields
    }
  }
`);

export const ORDER_CHANGED = graphql(`
  subscription OrderChanged {
    serviceOrderChanged {
      orderId
      type
      order {
        ...OrderFields
      }
      event {
        ...EventFields
      }
    }
  }
`);
