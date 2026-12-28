/* eslint-disable */
import * as types from './graphql';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  fragment OrderFields on ServiceOrder {\n    id\n    code\n    title\n    status\n    priority\n    version\n    scheduledAt\n    updatedAt\n    availableTransitions\n    customer {\n      id\n      name\n    }\n    assignedTechnician {\n      id\n      fullName\n    }\n    location {\n      address\n      latitude\n      longitude\n    }\n  }\n": typeof types.OrderFieldsFragmentDoc,
    "\n  fragment AuthFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    refreshToken\n    user {\n      ...ViewerFields\n    }\n  }\n": typeof types.AuthFieldsFragmentDoc,
    "\n  fragment ViewerFields on User {\n    id\n    fullName\n    role\n    organization {\n      id\n      name\n      timezone\n    }\n  }\n": typeof types.ViewerFieldsFragmentDoc,
    "\n  mutation Login($input: LoginInput!) {\n    login(input: $input) {\n      ...AuthFields\n    }\n  }\n": typeof types.LoginDocument,
    "\n  mutation RefreshSession($refreshToken: String!) {\n    refreshSession(refreshToken: $refreshToken) {\n      ...AuthFields\n    }\n  }\n": typeof types.RefreshSessionDocument,
    "\n  mutation Logout($refreshToken: String!) {\n    logout(refreshToken: $refreshToken)\n  }\n": typeof types.LogoutDocument,
    "\n  query Me {\n    me {\n      ...ViewerFields\n    }\n  }\n": typeof types.MeDocument,
    "\n  query Orders($first: Int!, $after: String, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, after: $after, filter: $filter, sort: $sort) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n": typeof types.OrdersDocument,
    "\n  query MapOrders($first: Int!, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, filter: $filter, sort: $sort) {\n      totalCount\n      edges {\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n": typeof types.MapOrdersDocument,
    "\n  query OrderDetail($id: ID!) {\n    serviceOrder(id: $id) {\n      ...OrderFields\n      customer {\n        id\n        name\n        defaultLocation {\n          address\n          latitude\n          longitude\n        }\n      }\n      description\n      createdAt\n      startedAt\n      completedAt\n      evidence {\n        id\n        kind\n        note\n        photoUrl\n        visibleToClient\n        capturedAt\n        createdBy {\n          id\n          fullName\n        }\n      }\n      events {\n        ...EventFields\n      }\n    }\n  }\n": typeof types.OrderDetailDocument,
    "\n  fragment EventFields on ServiceOrderEvent {\n    id\n    type\n    fromStatus\n    toStatus\n    note\n    createdAt\n    actor {\n      id\n      fullName\n    }\n  }\n": typeof types.EventFieldsFragmentDoc,
    "\n  query Metrics($from: DateTime!, $to: DateTime!) {\n    dashboardMetrics(from: $from, to: $to) {\n      activeCount\n      unassignedCount\n      overdueCount\n      urgentActiveCount\n      completedInPeriod\n      averageResolutionMinutes\n      countsByStatus {\n        status\n        count\n      }\n    }\n  }\n": typeof types.MetricsDocument,
    "\n  query Technicians {\n    users(first: 100, filter: { role: TECHNICIAN, isActive: true }) {\n      edges {\n        node {\n          id\n          fullName\n        }\n      }\n    }\n  }\n": typeof types.TechniciansDocument,
    "\n  fragment CustomerFields on Customer {\n    id\n    name\n    contactName\n    email\n    phone\n    isActive\n    defaultLocation {\n      address\n      latitude\n      longitude\n    }\n  }\n": typeof types.CustomerFieldsFragmentDoc,
    "\n  fragment UserFields on User {\n    id\n    fullName\n    email\n    phone\n    role\n    isActive\n    customer {\n      id\n      name\n    }\n  }\n": typeof types.UserFieldsFragmentDoc,
    "\n  query Customers($first: Int!, $after: String, $search: String, $isActive: Boolean) {\n    customers(first: $first, after: $after, search: $search, isActive: $isActive) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...CustomerFields\n        }\n      }\n    }\n  }\n": typeof types.CustomersDocument,
    "\n  query Users($first: Int!, $after: String, $filter: UserFilter) {\n    users(first: $first, after: $after, filter: $filter) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...UserFields\n        }\n      }\n    }\n  }\n": typeof types.UsersDocument,
    "\n  mutation CreateCustomer($input: CreateCustomerInput!) {\n    createCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n": typeof types.CreateCustomerDocument,
    "\n  mutation UpdateCustomer($input: UpdateCustomerInput!) {\n    updateCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n": typeof types.UpdateCustomerDocument,
    "\n  mutation CreateUser($input: CreateUserInput!) {\n    createUser(input: $input) {\n      ...UserFields\n    }\n  }\n": typeof types.CreateUserDocument,
    "\n  mutation UpdateUser($input: UpdateUserInput!) {\n    updateUser(input: $input) {\n      ...UserFields\n    }\n  }\n": typeof types.UpdateUserDocument,
    "\n  mutation ChangeStatus($input: ChangeOrderStatusInput!) {\n    changeOrderStatus(input: $input) {\n      ...OrderFields\n    }\n  }\n": typeof types.ChangeStatusDocument,
    "\n  mutation AssignTechnician($input: AssignTechnicianInput!) {\n    assignTechnician(input: $input) {\n      ...OrderFields\n    }\n  }\n": typeof types.AssignTechnicianDocument,
    "\n  mutation ChangePriority($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n": typeof types.ChangePriorityDocument,
    "\n  mutation ChangeLocation($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n": typeof types.ChangeLocationDocument,
    "\n  mutation ShareEvidence($evidenceId: ID!, $visibleToClient: Boolean!) {\n    setEvidenceVisibility(evidenceId: $evidenceId, visibleToClient: $visibleToClient) {\n      id\n      visibleToClient\n    }\n  }\n": typeof types.ShareEvidenceDocument,
    "\n  mutation CreateOrder($input: CreateServiceOrderInput!) {\n    createServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n": typeof types.CreateOrderDocument,
    "\n  subscription OrderChanged {\n    serviceOrderChanged {\n      orderId\n      type\n      order {\n        ...OrderFields\n      }\n      event {\n        ...EventFields\n      }\n    }\n  }\n": typeof types.OrderChangedDocument,
};
const documents: Documents = {
    "\n  fragment OrderFields on ServiceOrder {\n    id\n    code\n    title\n    status\n    priority\n    version\n    scheduledAt\n    updatedAt\n    availableTransitions\n    customer {\n      id\n      name\n    }\n    assignedTechnician {\n      id\n      fullName\n    }\n    location {\n      address\n      latitude\n      longitude\n    }\n  }\n": types.OrderFieldsFragmentDoc,
    "\n  fragment AuthFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    refreshToken\n    user {\n      ...ViewerFields\n    }\n  }\n": types.AuthFieldsFragmentDoc,
    "\n  fragment ViewerFields on User {\n    id\n    fullName\n    role\n    organization {\n      id\n      name\n      timezone\n    }\n  }\n": types.ViewerFieldsFragmentDoc,
    "\n  mutation Login($input: LoginInput!) {\n    login(input: $input) {\n      ...AuthFields\n    }\n  }\n": types.LoginDocument,
    "\n  mutation RefreshSession($refreshToken: String!) {\n    refreshSession(refreshToken: $refreshToken) {\n      ...AuthFields\n    }\n  }\n": types.RefreshSessionDocument,
    "\n  mutation Logout($refreshToken: String!) {\n    logout(refreshToken: $refreshToken)\n  }\n": types.LogoutDocument,
    "\n  query Me {\n    me {\n      ...ViewerFields\n    }\n  }\n": types.MeDocument,
    "\n  query Orders($first: Int!, $after: String, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, after: $after, filter: $filter, sort: $sort) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n": types.OrdersDocument,
    "\n  query MapOrders($first: Int!, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, filter: $filter, sort: $sort) {\n      totalCount\n      edges {\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n": types.MapOrdersDocument,
    "\n  query OrderDetail($id: ID!) {\n    serviceOrder(id: $id) {\n      ...OrderFields\n      customer {\n        id\n        name\n        defaultLocation {\n          address\n          latitude\n          longitude\n        }\n      }\n      description\n      createdAt\n      startedAt\n      completedAt\n      evidence {\n        id\n        kind\n        note\n        photoUrl\n        visibleToClient\n        capturedAt\n        createdBy {\n          id\n          fullName\n        }\n      }\n      events {\n        ...EventFields\n      }\n    }\n  }\n": types.OrderDetailDocument,
    "\n  fragment EventFields on ServiceOrderEvent {\n    id\n    type\n    fromStatus\n    toStatus\n    note\n    createdAt\n    actor {\n      id\n      fullName\n    }\n  }\n": types.EventFieldsFragmentDoc,
    "\n  query Metrics($from: DateTime!, $to: DateTime!) {\n    dashboardMetrics(from: $from, to: $to) {\n      activeCount\n      unassignedCount\n      overdueCount\n      urgentActiveCount\n      completedInPeriod\n      averageResolutionMinutes\n      countsByStatus {\n        status\n        count\n      }\n    }\n  }\n": types.MetricsDocument,
    "\n  query Technicians {\n    users(first: 100, filter: { role: TECHNICIAN, isActive: true }) {\n      edges {\n        node {\n          id\n          fullName\n        }\n      }\n    }\n  }\n": types.TechniciansDocument,
    "\n  fragment CustomerFields on Customer {\n    id\n    name\n    contactName\n    email\n    phone\n    isActive\n    defaultLocation {\n      address\n      latitude\n      longitude\n    }\n  }\n": types.CustomerFieldsFragmentDoc,
    "\n  fragment UserFields on User {\n    id\n    fullName\n    email\n    phone\n    role\n    isActive\n    customer {\n      id\n      name\n    }\n  }\n": types.UserFieldsFragmentDoc,
    "\n  query Customers($first: Int!, $after: String, $search: String, $isActive: Boolean) {\n    customers(first: $first, after: $after, search: $search, isActive: $isActive) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...CustomerFields\n        }\n      }\n    }\n  }\n": types.CustomersDocument,
    "\n  query Users($first: Int!, $after: String, $filter: UserFilter) {\n    users(first: $first, after: $after, filter: $filter) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...UserFields\n        }\n      }\n    }\n  }\n": types.UsersDocument,
    "\n  mutation CreateCustomer($input: CreateCustomerInput!) {\n    createCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n": types.CreateCustomerDocument,
    "\n  mutation UpdateCustomer($input: UpdateCustomerInput!) {\n    updateCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n": types.UpdateCustomerDocument,
    "\n  mutation CreateUser($input: CreateUserInput!) {\n    createUser(input: $input) {\n      ...UserFields\n    }\n  }\n": types.CreateUserDocument,
    "\n  mutation UpdateUser($input: UpdateUserInput!) {\n    updateUser(input: $input) {\n      ...UserFields\n    }\n  }\n": types.UpdateUserDocument,
    "\n  mutation ChangeStatus($input: ChangeOrderStatusInput!) {\n    changeOrderStatus(input: $input) {\n      ...OrderFields\n    }\n  }\n": types.ChangeStatusDocument,
    "\n  mutation AssignTechnician($input: AssignTechnicianInput!) {\n    assignTechnician(input: $input) {\n      ...OrderFields\n    }\n  }\n": types.AssignTechnicianDocument,
    "\n  mutation ChangePriority($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n": types.ChangePriorityDocument,
    "\n  mutation ChangeLocation($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n": types.ChangeLocationDocument,
    "\n  mutation ShareEvidence($evidenceId: ID!, $visibleToClient: Boolean!) {\n    setEvidenceVisibility(evidenceId: $evidenceId, visibleToClient: $visibleToClient) {\n      id\n      visibleToClient\n    }\n  }\n": types.ShareEvidenceDocument,
    "\n  mutation CreateOrder($input: CreateServiceOrderInput!) {\n    createServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n": types.CreateOrderDocument,
    "\n  subscription OrderChanged {\n    serviceOrderChanged {\n      orderId\n      type\n      order {\n        ...OrderFields\n      }\n      event {\n        ...EventFields\n      }\n    }\n  }\n": types.OrderChangedDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment OrderFields on ServiceOrder {\n    id\n    code\n    title\n    status\n    priority\n    version\n    scheduledAt\n    updatedAt\n    availableTransitions\n    customer {\n      id\n      name\n    }\n    assignedTechnician {\n      id\n      fullName\n    }\n    location {\n      address\n      latitude\n      longitude\n    }\n  }\n"): (typeof documents)["\n  fragment OrderFields on ServiceOrder {\n    id\n    code\n    title\n    status\n    priority\n    version\n    scheduledAt\n    updatedAt\n    availableTransitions\n    customer {\n      id\n      name\n    }\n    assignedTechnician {\n      id\n      fullName\n    }\n    location {\n      address\n      latitude\n      longitude\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AuthFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    refreshToken\n    user {\n      ...ViewerFields\n    }\n  }\n"): (typeof documents)["\n  fragment AuthFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    refreshToken\n    user {\n      ...ViewerFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ViewerFields on User {\n    id\n    fullName\n    role\n    organization {\n      id\n      name\n      timezone\n    }\n  }\n"): (typeof documents)["\n  fragment ViewerFields on User {\n    id\n    fullName\n    role\n    organization {\n      id\n      name\n      timezone\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Login($input: LoginInput!) {\n    login(input: $input) {\n      ...AuthFields\n    }\n  }\n"): (typeof documents)["\n  mutation Login($input: LoginInput!) {\n    login(input: $input) {\n      ...AuthFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RefreshSession($refreshToken: String!) {\n    refreshSession(refreshToken: $refreshToken) {\n      ...AuthFields\n    }\n  }\n"): (typeof documents)["\n  mutation RefreshSession($refreshToken: String!) {\n    refreshSession(refreshToken: $refreshToken) {\n      ...AuthFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Logout($refreshToken: String!) {\n    logout(refreshToken: $refreshToken)\n  }\n"): (typeof documents)["\n  mutation Logout($refreshToken: String!) {\n    logout(refreshToken: $refreshToken)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Me {\n    me {\n      ...ViewerFields\n    }\n  }\n"): (typeof documents)["\n  query Me {\n    me {\n      ...ViewerFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Orders($first: Int!, $after: String, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, after: $after, filter: $filter, sort: $sort) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query Orders($first: Int!, $after: String, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, after: $after, filter: $filter, sort: $sort) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MapOrders($first: Int!, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, filter: $filter, sort: $sort) {\n      totalCount\n      edges {\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query MapOrders($first: Int!, $filter: ServiceOrderFilter, $sort: OrderSort!) {\n    serviceOrders(first: $first, filter: $filter, sort: $sort) {\n      totalCount\n      edges {\n        node {\n          ...OrderFields\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query OrderDetail($id: ID!) {\n    serviceOrder(id: $id) {\n      ...OrderFields\n      customer {\n        id\n        name\n        defaultLocation {\n          address\n          latitude\n          longitude\n        }\n      }\n      description\n      createdAt\n      startedAt\n      completedAt\n      evidence {\n        id\n        kind\n        note\n        photoUrl\n        visibleToClient\n        capturedAt\n        createdBy {\n          id\n          fullName\n        }\n      }\n      events {\n        ...EventFields\n      }\n    }\n  }\n"): (typeof documents)["\n  query OrderDetail($id: ID!) {\n    serviceOrder(id: $id) {\n      ...OrderFields\n      customer {\n        id\n        name\n        defaultLocation {\n          address\n          latitude\n          longitude\n        }\n      }\n      description\n      createdAt\n      startedAt\n      completedAt\n      evidence {\n        id\n        kind\n        note\n        photoUrl\n        visibleToClient\n        capturedAt\n        createdBy {\n          id\n          fullName\n        }\n      }\n      events {\n        ...EventFields\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment EventFields on ServiceOrderEvent {\n    id\n    type\n    fromStatus\n    toStatus\n    note\n    createdAt\n    actor {\n      id\n      fullName\n    }\n  }\n"): (typeof documents)["\n  fragment EventFields on ServiceOrderEvent {\n    id\n    type\n    fromStatus\n    toStatus\n    note\n    createdAt\n    actor {\n      id\n      fullName\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Metrics($from: DateTime!, $to: DateTime!) {\n    dashboardMetrics(from: $from, to: $to) {\n      activeCount\n      unassignedCount\n      overdueCount\n      urgentActiveCount\n      completedInPeriod\n      averageResolutionMinutes\n      countsByStatus {\n        status\n        count\n      }\n    }\n  }\n"): (typeof documents)["\n  query Metrics($from: DateTime!, $to: DateTime!) {\n    dashboardMetrics(from: $from, to: $to) {\n      activeCount\n      unassignedCount\n      overdueCount\n      urgentActiveCount\n      completedInPeriod\n      averageResolutionMinutes\n      countsByStatus {\n        status\n        count\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Technicians {\n    users(first: 100, filter: { role: TECHNICIAN, isActive: true }) {\n      edges {\n        node {\n          id\n          fullName\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query Technicians {\n    users(first: 100, filter: { role: TECHNICIAN, isActive: true }) {\n      edges {\n        node {\n          id\n          fullName\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment CustomerFields on Customer {\n    id\n    name\n    contactName\n    email\n    phone\n    isActive\n    defaultLocation {\n      address\n      latitude\n      longitude\n    }\n  }\n"): (typeof documents)["\n  fragment CustomerFields on Customer {\n    id\n    name\n    contactName\n    email\n    phone\n    isActive\n    defaultLocation {\n      address\n      latitude\n      longitude\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment UserFields on User {\n    id\n    fullName\n    email\n    phone\n    role\n    isActive\n    customer {\n      id\n      name\n    }\n  }\n"): (typeof documents)["\n  fragment UserFields on User {\n    id\n    fullName\n    email\n    phone\n    role\n    isActive\n    customer {\n      id\n      name\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Customers($first: Int!, $after: String, $search: String, $isActive: Boolean) {\n    customers(first: $first, after: $after, search: $search, isActive: $isActive) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...CustomerFields\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query Customers($first: Int!, $after: String, $search: String, $isActive: Boolean) {\n    customers(first: $first, after: $after, search: $search, isActive: $isActive) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...CustomerFields\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Users($first: Int!, $after: String, $filter: UserFilter) {\n    users(first: $first, after: $after, filter: $filter) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...UserFields\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query Users($first: Int!, $after: String, $filter: UserFilter) {\n    users(first: $first, after: $after, filter: $filter) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        cursor\n        node {\n          ...UserFields\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateCustomer($input: CreateCustomerInput!) {\n    createCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateCustomer($input: CreateCustomerInput!) {\n    createCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCustomer($input: UpdateCustomerInput!) {\n    updateCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateCustomer($input: UpdateCustomerInput!) {\n    updateCustomer(input: $input) {\n      ...CustomerFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateUser($input: CreateUserInput!) {\n    createUser(input: $input) {\n      ...UserFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateUser($input: CreateUserInput!) {\n    createUser(input: $input) {\n      ...UserFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateUser($input: UpdateUserInput!) {\n    updateUser(input: $input) {\n      ...UserFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateUser($input: UpdateUserInput!) {\n    updateUser(input: $input) {\n      ...UserFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangeStatus($input: ChangeOrderStatusInput!) {\n    changeOrderStatus(input: $input) {\n      ...OrderFields\n    }\n  }\n"): (typeof documents)["\n  mutation ChangeStatus($input: ChangeOrderStatusInput!) {\n    changeOrderStatus(input: $input) {\n      ...OrderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AssignTechnician($input: AssignTechnicianInput!) {\n    assignTechnician(input: $input) {\n      ...OrderFields\n    }\n  }\n"): (typeof documents)["\n  mutation AssignTechnician($input: AssignTechnicianInput!) {\n    assignTechnician(input: $input) {\n      ...OrderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangePriority($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n"): (typeof documents)["\n  mutation ChangePriority($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangeLocation($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n"): (typeof documents)["\n  mutation ChangeLocation($input: UpdateServiceOrderInput!) {\n    updateServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ShareEvidence($evidenceId: ID!, $visibleToClient: Boolean!) {\n    setEvidenceVisibility(evidenceId: $evidenceId, visibleToClient: $visibleToClient) {\n      id\n      visibleToClient\n    }\n  }\n"): (typeof documents)["\n  mutation ShareEvidence($evidenceId: ID!, $visibleToClient: Boolean!) {\n    setEvidenceVisibility(evidenceId: $evidenceId, visibleToClient: $visibleToClient) {\n      id\n      visibleToClient\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateOrder($input: CreateServiceOrderInput!) {\n    createServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateOrder($input: CreateServiceOrderInput!) {\n    createServiceOrder(input: $input) {\n      ...OrderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  subscription OrderChanged {\n    serviceOrderChanged {\n      orderId\n      type\n      order {\n        ...OrderFields\n      }\n      event {\n        ...EventFields\n      }\n    }\n  }\n"): (typeof documents)["\n  subscription OrderChanged {\n    serviceOrderChanged {\n      orderId\n      type\n      order {\n        ...OrderFields\n      }\n      event {\n        ...EventFields\n      }\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;