# Multi-stage build for the Silver Cloud Aftercare, Repair & Warranty Claims Service
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY SilverCloud.Aftercare.sln ./
COPY src/SilverCloud.Aftercare.Api/SilverCloud.Aftercare.Api.csproj src/SilverCloud.Aftercare.Api/
COPY tests/SilverCloud.Aftercare.Tests/SilverCloud.Aftercare.Tests.csproj tests/SilverCloud.Aftercare.Tests/
RUN dotnet restore SilverCloud.Aftercare.sln

COPY src ./src
COPY tests ./tests
RUN dotnet test SilverCloud.Aftercare.sln --configuration Release
RUN dotnet publish src/SilverCloud.Aftercare.Api/SilverCloud.Aftercare.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://+:8098
ENV DOTNET_EnableDiagnostics=0
EXPOSE 8098

USER $APP_UID

HEALTHCHECK --interval=30s --timeout=3s --start-period=8s --retries=3 \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8098 && printf 'GET /health HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && head -n1 <&3 | grep -q '200 OK'"]

ENTRYPOINT ["dotnet", "SilverCloud.Aftercare.Api.dll"]
