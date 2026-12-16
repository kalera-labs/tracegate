# Verified Atlassian Teamwork Graph (TWG) Schema & Live Site Notes

Captured live on 2026-12-16 from `https://<your-site>.atlassian.net/gateway/api/graphql/twg/schema` (173 KB SDL) and verified with `@forge/api` v8.6.1 + `@forge/cli` v16.2.0 (`forge lint`, `forge deploy`, `forge install`).

## Dev Site Metadata
- **Site URL:** `https://<your-site>.atlassian.net`
- **Cloud ID:** `<cloudId>`
- **Forge App ID:** `ari:cloud:ecosystem::app/37c69bb1-b8ff-4006-a0e4-f137601caf09`
- **Installed on:** Jira + Confluence (`development` environment)

## Runtime Call Surface (`@forge/api` v8.6.1)
- `api.asUser().requestTeamworkGraph(query, variables, operationName, extensions, headers)`
  - Sends `POST /graphql/twg` via Stargate FPP.
  - Automatically injects `X-Query-Context` from `runtime.__getRuntime().contextAri` when not supplied.
  - **Only exists on `api.asUser()`** (not on `api.asApp()`).
  - Always pass `operationName` matching the query's operation name.

## Critical TWG Schema Rules (Verified Against Live SDL)
1. **No `graphStore` wrapper:** Curated queries are root fields directly on `Query`.
2. **Union nodes:** Every `edge.node` is a GraphQL union — queries **must** include `__typename` and inline fragments (`... on ConcreteType { ... }`).
3. **Full ARIs required for all IDs:**
   - User ARI: `ari:cloud:identity::user/${accountId}`
   - Jira Work Item ARI: `ari:cloud:jira:${cloudId}:issue/${issueId}` (numeric Jira `issue.id`, **not** `issue.key`)
   - Confluence Page ARI: `ari:cloud:confluence:${cloudId}:page/${pageId}`
4. **Argument names:**
   - `atlassianUserInTeams` uses **`userId: ID!`** (not `id: ID!`).
   - The other 5 curated queries use **`id: ID!`**.
   - All 6 accept `first: Int` (max 25).
5. **Fail-closed scopes:** Missing any `read:graph:<object-type>:<product>` scope causes that field or node type to silently return empty results rather than an error. All 14 required `read:graph:*` scopes are declared in `app/manifest.yml`.

## Verified Curated Queries

```graphql
# 1. User -> Teams (var: $userId = ari:cloud:identity::user/<accountId>)
query atlassianUserInTeams($userId: ID!) {
  atlassianUserInTeams(userId: $userId, first: 25) {
    edges {
      node {
        __typename
        ... on AtlassianTeam {
          id
          displayName
          description
        }
      }
    }
  }
}

# 2. Jira Work Item -> Hierarchy (var: $id = ari:cloud:jira:<cloudId>:issue/<issueId>)
# Optional arg: kinds: [PARENT, CHILD, BLOCKS, BLOCKED_BY, LINKED]
query jiraWorkItemHierarchy($id: ID!) {
  jiraWorkItemHierarchy(id: $id, first: 25) {
    edges {
      node {
        __typename
        ... on JiraWorkItem {
          id
          issueId
          key
          summary
          webUrl
          status {
            name
          }
        }
      }
    }
  }
}

# 3. Jira Work Item -> Development Artifacts (var: $id = issue ARI)
query jiraWorkItemDevelopmentArtifacts($id: ID!) {
  jiraWorkItemDevelopmentArtifacts(id: $id, first: 25) {
    edges {
      node {
        __typename
        ... on ExternalPullRequest { id title displayName url status containerId }
        ... on ExternalCommit { id message displayName url containerId }
        ... on ExternalBranch { id name displayName url containerId }
        ... on ExternalBuild { id displayName state url containerId }
        ... on ExternalDeployment { id displayName label state url containerId }
        ... on ExternalDesign { id displayName status url }
        ... on ExternalRepository { id name displayName url }
      }
    }
  }
}

# 4. Jira Work Item -> Goals (var: $id = issue ARI)
query jiraWorkItemGoals($id: ID!) {
  jiraWorkItemGoals(id: $id, first: 25) {
    edges {
      node {
        __typename
        ... on AtlassianGoal {
          id
          key
          name
          url
          archived
          goalType {
            name
          }
        }
      }
    }
  }
}

# 5. Confluence Page -> Owners (var: $id = ari:cloud:confluence:<cloudId>:page/<pageId>)
query confluencePageOwners($id: ID!) {
  confluencePageOwners(id: $id, first: 25) {
    edges {
      node {
        __typename
        ... on AtlassianUser {
          id
          accountId
          name
          email
        }
      }
    }
  }
}

# 6. Confluence Page -> Linked Confluence Pages (var: $id = page ARI)
query confluencePageLinkedConfluencePages($id: ID!) {
  confluencePageLinkedConfluencePages(id: $id, first: 25) {
    edges {
      node {
        __typename
        ... on ConfluencePage {
          id
          pageId
          title
          webUrl
        }
      }
    }
  }
}
```

## Required `read:graph:*` Scopes in `manifest.yml`
- `read:graph:issue:jira`
- `read:graph:issue-status:jira`
- `read:graph:project:jira`
- `read:graph:user:atlassian`
- `read:graph:team:atlassian`
- `read:graph:goal:atlassian`
- `read:graph:page:confluence`
- `read:graph:pull-request:external`
- `read:graph:commit:external`
- `read:graph:branch:external`
- `read:graph:build:external`
- `read:graph:deployment:external`
- `read:graph:design:external`
- `read:graph:repository:external`
