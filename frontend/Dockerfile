# Build the dashboard, then serve the static files with nginx.
# The Evaluations page bundles evals/baseline.json and the dataset at build
# time; docker-compose.yml passes the evals folder in as the extra build
# context "evals".
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
COPY --from=evals baseline.json /evals/baseline.json
COPY --from=evals datasets/ /evals/datasets/
ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
