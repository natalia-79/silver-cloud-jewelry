# Multi-stage build for the Silver Cloud Concierge & Armored Vault Delivery Service
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY SilverCloud.Concierge.sln ./
COPY src/SilverCloud.Concierge.Api/SilverCloud.Concierge.Api.csproj src/SilverCloud.Concierge.Api/
COPY tests/SilverCloud.Concierge.Tests/SilverCloud.Concierge.Tests.csproj tests/SilverCloud.Concierge.Tests/
RUN dotnet restore SilverCloud.Concierge.sln

COPY src ./src
COPY tests ./tests
RUN dotnet test SilverCloud.Concierge.sln --configuration Release
RUN dotnet publish src/SilverCloud.Concierge.Api/SilverCloud.Concierge.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://+:8090
ENV DOTNET_EnableDiagnostics=0
EXPOSE 8090

USER $APP_UID

HEALTHCHECK --interval=30s --timeout=3s --start-period=8s --retries=3 \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8090 && printf 'GET /health HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && head -n1 <&3 | grep -q '200 OK'"]

ENTRYPOINT ["dotnet", "SilverCloud.Concierge.Api.dll"]
